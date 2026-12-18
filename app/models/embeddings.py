from __future__ import annotations

from collections import OrderedDict
import hashlib
import threading
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.pipeline import FeatureUnion
from sklearn.preprocessing import normalize


class SemanticEmbedder:
    """
    Hybrid text embedder.
    Uses `sentence-transformers` when installed and enabled; otherwise uses a fast
    L2-normalized word + character n-gram TF-IDF cosine backend via scikit-learn (< 5 ms on CPU).
    """

    def __init__(self, backend: str = "auto", model_name: str = "all-MiniLM-L6-v2", cache_size: int = 2048):
        self.requested_backend = backend
        self.model_name = model_name
        self.cache_size = cache_size
        self._st_model = None
        self._active_backend = "tfidf-word-char"
        self._vec_cache: OrderedDict[str, np.ndarray] = OrderedDict()
        self._cache_lock = threading.Lock()

        if backend in ("auto", "sentence-transformers"):
            try:
                from sentence_transformers import SentenceTransformer  # type: ignore

                self._st_model = SentenceTransformer(model_name)
                self._active_backend = f"sentence-transformers:{model_name}"
            except Exception:
                self._st_model = None
                self._active_backend = "tfidf-word-char"

    @property
    def backend_name(self) -> str:
        return self._active_backend

    def _cache_key(self, text: str) -> str:
        return hashlib.sha1(text.encode("utf-8", errors="ignore")).hexdigest()

    def _encode_st(self, texts: list[str]) -> np.ndarray:
        assert self._st_model is not None
        results: list[np.ndarray | None] = [None] * len(texts)
        missing_indices: list[int] = []
        missing_texts: list[str] = []

        with self._cache_lock:
            for idx, text in enumerate(texts):
                key = self._cache_key(text)
                cached = self._vec_cache.get(key)
                if cached is not None:
                    self._vec_cache.move_to_end(key)
                    results[idx] = cached
                else:
                    missing_indices.append(idx)
                    missing_texts.append(text)

        if missing_texts:
            encoded = self._st_model.encode(
                missing_texts,
                normalize_embeddings=True,
                show_progress_bar=False,
            )
            with self._cache_lock:
                for idx, vec in zip(missing_indices, encoded):
                    arr = np.asarray(vec, dtype=np.float32)
                    key = self._cache_key(texts[idx])
                    self._vec_cache[key] = arr
                    if len(self._vec_cache) > self.cache_size:
                        self._vec_cache.popitem(last=False)
                    results[idx] = arr

        return np.vstack([r for r in results if r is not None])

    def similarity_against_many(self, query: str, documents: list[str]) -> list[float]:
        if not documents:
            return []

        clean_query = (query or "").strip()
        clean_docs = [(d or "").strip() for d in documents]
        if not clean_query or all(not d for d in clean_docs):
            return [0.0 if (not clean_query or not d) else 0.0 for d in clean_docs]

        if self._st_model is not None:
            safe_docs = [d or "empty" for d in clean_docs]
            all_vecs = self._encode_st([clean_query, *safe_docs])
            q_vec = all_vecs[0]
            doc_vecs = all_vecs[1:]
            sims = np.clip(doc_vecs @ q_vec, 0.0, 1.0)
            return [0.0 if not d else float(x) for d, x in zip(clean_docs, sims)]

        safe_docs = [d or "empty" for d in clean_docs]
        corpus = [clean_query, *safe_docs]

        matrix = None
        try:
            union = FeatureUnion(
                [
                    ("word", TfidfVectorizer(ngram_range=(1, 2), stop_words="english", sublinear_tf=True)),
                    ("char", TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True)),
                ]
            )
            matrix = union.fit_transform(corpus)
        except ValueError:
            # Fallback when inputs contain only stop words or punctuation (empty word vocabulary)
            try:
                char_vec = TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 5), sublinear_tf=True)
                matrix = char_vec.fit_transform(corpus)
            except ValueError:
                return [0.0] * len(clean_docs)

        matrix = normalize(matrix, norm="l2", copy=False)
        q_vec = matrix[0]
        doc_matrix = matrix[1:]
        sims = (doc_matrix @ q_vec.T).toarray().ravel()
        sims = np.clip(sims, 0.0, 1.0)
        return [0.0 if not d else float(x) for d, x in zip(clean_docs, sims)]
