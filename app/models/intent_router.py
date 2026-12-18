from __future__ import annotations

from pathlib import Path
import threading
import time
import joblib
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import FeatureUnion, Pipeline

ROUTINE_SKIP_LLM_INTENTS = frozenset(
    {
        "SLOT_ANSWER",
        "ACKNOWLEDGMENT_ONLY",
        "BUDGET_UPDATE",
        "TIMELINE_UPDATE",
        "FEATURE_REMOVAL",
        "PLATFORM_ADDITION",
        "PLATFORM_REMOVAL",
        "BRIEF_REQUEST",
    }
)

SEED_INTENT_EXAMPLES: list[tuple[str, str]] = [
    # ACKNOWLEDGMENT_ONLY
    ("ok", "ACKNOWLEDGMENT_ONLY"),
    ("okay", "ACKNOWLEDGMENT_ONLY"),
    ("sounds good", "ACKNOWLEDGMENT_ONLY"),
    ("looks good", "ACKNOWLEDGMENT_ONLY"),
    ("thanks", "ACKNOWLEDGMENT_ONLY"),
    ("thank you", "ACKNOWLEDGMENT_ONLY"),
    ("great", "ACKNOWLEDGMENT_ONLY"),
    ("got it", "ACKNOWLEDGMENT_ONLY"),
    ("alright", "ACKNOWLEDGMENT_ONLY"),
    ("cool", "ACKNOWLEDGMENT_ONLY"),
    ("noted", "ACKNOWLEDGMENT_ONLY"),
    ("perfect", "ACKNOWLEDGMENT_ONLY"),
    # BUDGET_UPDATE
    ("budget is $3000", "BUDGET_UPDATE"),
    ("change budget to 5000", "BUDGET_UPDATE"),
    ("my budget is $2,500 - $4,000", "BUDGET_UPDATE"),
    ("around 150000 INR", "BUDGET_UPDATE"),
    ("set budget 8000 dollars", "BUDGET_UPDATE"),
    ("we can spend up to $6000", "BUDGET_UPDATE"),
    ("$5,000 - $10,000", "BUDGET_UPDATE"),
    ("$2,000 - $5,000", "BUDGET_UPDATE"),
    ("budget around 4k", "BUDGET_UPDATE"),
    # TIMELINE_UPDATE
    ("4 to 6 weeks", "TIMELINE_UPDATE"),
    ("6 to 8 weeks", "TIMELINE_UPDATE"),
    ("2 to 3 months", "TIMELINE_UPDATE"),
    ("change timeline to 5 weeks", "TIMELINE_UPDATE"),
    ("we need to launch in 6 weeks", "TIMELINE_UPDATE"),
    ("target timeline is 2 months", "TIMELINE_UPDATE"),
    ("finish within 4 weeks", "TIMELINE_UPDATE"),
    ("deadline is 8 weeks", "TIMELINE_UPDATE"),
    # SLOT_ANSWER
    ("They should purchase directly.", "SLOT_ANSWER"),
    ("Only browse products and contact the store.", "SLOT_ANSWER"),
    ("UPI and cards.", "SLOT_ANSWER"),
    ("UPI, cards, and cash on delivery.", "SLOT_ANSWER"),
    ("Cards and net banking only.", "SLOT_ANSWER"),
    ("Yes, sizes/colors, inventory, and an admin panel.", "SLOT_ANSWER"),
    ("Just a simple product catalog and order list.", "SLOT_ANSWER"),
    ("Customers and an admin team.", "SLOT_ANSWER"),
    ("Buyers, sellers/providers, and an admin.", "SLOT_ANSWER"),
    ("Sign up, browse/search, and complete a transaction.", "SLOT_ANSWER"),
    ("Submit a request, track progress, and approve completion.", "SLOT_ANSWER"),
    ("Monthly subscriptions via Stripe/cards.", "SLOT_ANSWER"),
    ("No online payments needed in v1.", "SLOT_ANSWER"),
    ("Both iOS and Android sharing the same backend and catalog.", "SLOT_ANSWER"),
    ("Android first, sharing the same backend.", "SLOT_ANSWER"),
    ("Push notifications for order updates and saved wishlists.", "SLOT_ANSWER"),
    # FEATURE_ADDITION
    ("add sms alerts for orders", "FEATURE_ADDITION"),
    ("Add: WhatsApp order alerts", "FEATURE_ADDITION"),
    ("also include wishlist and coupons", "FEATURE_ADDITION"),
    ("please add invoice pdf download after payment", "FEATURE_ADDITION"),
    ("we need dark mode and search filters", "FEATURE_ADDITION"),
    ("include order tracking and email notifications", "FEATURE_ADDITION"),
    ("after payment customer receive digital receipt", "FEATURE_ADDITION"),
    ("one more thing add loyalty points", "FEATURE_ADDITION"),
    # FEATURE_REMOVAL
    ("no i dont need email and chat support", "FEATURE_REMOVAL"),
    ("remove analytics dashboard", "FEATURE_REMOVAL"),
    ("skip notifications", "FEATURE_REMOVAL"),
    ("exclude wishlist feature", "FEATURE_REMOVAL"),
    ("we don't want coupons or promo codes", "FEATURE_REMOVAL"),
    ("drop the blog module", "FEATURE_REMOVAL"),
    ("leave out chat support", "FEATURE_REMOVAL"),
    ("no need for reviews and ratings", "FEATURE_REMOVAL"),
    # PLATFORM_ADDITION
    ("also add a mobile app", "PLATFORM_ADDITION"),
    ("we need ios and android app too", "PLATFORM_ADDITION"),
    ("add mobile app for customers", "PLATFORM_ADDITION"),
    ("include flutter mobile app as well", "PLATFORM_ADDITION"),
    ("also build a website version", "PLATFORM_ADDITION"),
    # PLATFORM_REMOVAL
    ("remove mobile app", "PLATFORM_REMOVAL"),
    ("no mobile app needed only website", "PLATFORM_REMOVAL"),
    ("drop ios and android app", "PLATFORM_REMOVAL"),
    ("skip the website only mobile app", "PLATFORM_REMOVAL"),
    # FEATURE_SUGGESTION
    ("suggest some features", "FEATURE_SUGGESTION"),
    ("what else can we add?", "FEATURE_SUGGESTION"),
    ("any feature ideas for v1?", "FEATURE_SUGGESTION"),
    ("recommend some useful features", "FEATURE_SUGGESTION"),
    ("what other features do similar apps have?", "FEATURE_SUGGESTION"),
    ("give me some feature suggestions", "FEATURE_SUGGESTION"),
    # IDEA_REFINEMENT
    ("refine my idea", "IDEA_REFINEMENT"),
    ("improve this project brief", "IDEA_REFINEMENT"),
    ("what is missing in my project?", "IDEA_REFINEMENT"),
    ("make this project scope sharper and clearer", "IDEA_REFINEMENT"),
    ("review and polish my idea", "IDEA_REFINEMENT"),
    ("tighten the MVP scope", "IDEA_REFINEMENT"),
    # QUESTION_OR_CLARIFICATION
    ("Explain Milestone 2 deliverables.", "QUESTION_OR_CLARIFICATION"),
    ("how does escrow work here?", "QUESTION_OR_CLARIFICATION"),
    ("why is the budget estimate this range?", "QUESTION_OR_CLARIFICATION"),
    ("what stack would be best for this?", "QUESTION_OR_CLARIFICATION"),
    ("can we split this into 4 milestones?", "QUESTION_OR_CLARIFICATION"),
    ("should we launch web first before mobile?", "QUESTION_OR_CLARIFICATION"),
    # BRIEF_REQUEST
    ("show me the project brief", "BRIEF_REQUEST"),
    ("generate the final brief now", "BRIEF_REQUEST"),
    ("give me the summary blueprint", "BRIEF_REQUEST"),
    ("ready to see the project brief", "BRIEF_REQUEST"),
]


class IntentRouter:
    """Fast scikit-learn intent classifier with confidence gating for hybrid LLM routing."""

    def __init__(self, model_path: Path, confidence_threshold: float = 0.78):
        self.model_path = model_path
        self.confidence_threshold = confidence_threshold
        self._lock = threading.Lock()
        self.pipeline: Pipeline | None = None
        self.classes: list[str] = []
        self._load_or_train()

    def _build_pipeline(self) -> Pipeline:
        features = FeatureUnion(
            [
                ("word", TfidfVectorizer(ngram_range=(1, 3), sublinear_tf=True)),
                ("char", TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True)),
            ]
        )
        clf = LogisticRegression(C=6.0, max_iter=600)
        return Pipeline([("features", features), ("clf", clf)])

    def _load_or_train(self) -> None:
        if self.model_path.exists():
            try:
                loaded = joblib.load(self.model_path)
                if isinstance(loaded, Pipeline):
                    self.pipeline = loaded
                    self.classes = [str(c) for c in loaded.classes_]
                    return
            except Exception:
                pass
        self.train(SEED_INTENT_EXAMPLES, persist=True)

    def train(self, examples: list[tuple[str, str]], persist: bool = True) -> dict:
        cleaned = [(text.strip(), label.strip()) for text, label in examples if text and text.strip() and label and label.strip()]
        texts = [t for t, _ in cleaned]
        labels = [l for _, l in cleaned]
        unique_classes = sorted(set(labels))
        if len(unique_classes) < 2:
            raise ValueError("Training requires examples from at least 2 distinct intent classes.")

        pipeline = self._build_pipeline()
        pipeline.fit(texts, labels)
        classes = [str(c) for c in pipeline.classes_]

        with self._lock:
            self.pipeline = pipeline
            self.classes = classes

        if persist:
            self.model_path.parent.mkdir(parents=True, exist_ok=True)
            joblib.dump(pipeline, self.model_path)

        return {"sampleCount": len(texts), "classes": classes}

    def predict(
        self,
        text: str,
        history_len: int = 0,
        response_type: str = "NEXT_QUESTION",
        session_status: str = "IN_DISCOVERY",
    ) -> dict:
        start = time.perf_counter()
        with self._lock:
            pipeline = self.pipeline
            classes = self.classes
        assert pipeline is not None
        cleaned = (text or "").strip()
        if not cleaned:
            return {
                "intent": "ACKNOWLEDGMENT_ONLY",
                "confidence": 1.0,
                "shouldSkipLlm": history_len > 0,
                "topCandidates": [],
                "backend": "sklearn-tfidf-logreg",
                "latencyMs": 0.0,
            }

        probs = pipeline.predict_proba([cleaned])[0]
        order = np.argsort(probs)[::-1]
        best_idx = int(order[0])
        best_intent = str(classes[best_idx])
        confidence = float(probs[best_idx])

        top_candidates = [
            {"intent": str(classes[int(idx)]), "confidence": round(float(probs[int(idx)]), 4)}
            for idx in order[:3]
        ]

        # Never skip the LLM on Turn 1, or when first generating the brief, or on creative/Q&A intents.
        is_routine = best_intent in ROUTINE_SKIP_LLM_INTENTS
        is_safe_turn = history_len > 0 and (
            response_type == "NEXT_QUESTION"
            or session_status in ("BRIEF_READY", "APPROVED")
        )
        should_skip_llm = bool(
            is_routine and is_safe_turn and confidence >= self.confidence_threshold
        )

        latency_ms = round((time.perf_counter() - start) * 1000.0, 2)
        return {
            "intent": best_intent,
            "confidence": round(confidence, 4),
            "shouldSkipLlm": should_skip_llm,
            "topCandidates": top_candidates,
            "backend": "sklearn-tfidf-logreg",
            "latencyMs": latency_ms,
        }
