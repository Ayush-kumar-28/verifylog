from fastapi.testclient import TestClient

from app.main import app


def test_health_endpoint():
    with TestClient(app) as client:
        res = client.get("/health")
        assert res.status_code == 200
        data = res.json()
        assert data["status"] == "ok"
        assert data["service"] == "verifiedlog-ml"
        assert "embeddingBackend" in data
        assert "matcherBackend" in data


def test_intent_routing_gates_routine_vs_creative_turns():
    with TestClient(app) as client:
        # Turn 1 must never skip the LLM
        turn1 = client.post(
            "/v1/intent/classify",
            json={"text": "ok", "historyLen": 0, "responseType": "NEXT_QUESTION"},
        )
        assert turn1.status_code == 200
        assert turn1.json()["shouldSkipLlm"] is False

        # Routine acknowledgment on follow-up turn
        ack = client.post(
            "/v1/intent/classify",
            json={"text": "sounds good", "historyLen": 2, "responseType": "NEXT_QUESTION"},
        )
        assert ack.status_code == 200
        assert ack.json()["intent"] == "ACKNOWLEDGMENT_ONLY"
        assert ack.json()["confidence"] >= 0.78
        assert ack.json()["shouldSkipLlm"] is True

        # Creative refinement must always use LLM
        refine = client.post(
            "/v1/intent/classify",
            json={"text": "refine my idea", "historyLen": 3, "responseType": "PROJECT_BRIEF"},
        )
        assert refine.status_code == 200
        assert refine.json()["intent"] == "IDEA_REFINEMENT"
        assert refine.json()["shouldSkipLlm"] is False


def test_semantic_matching_ranker():
    with TestClient(app) as client:
        res = client.post(
            "/v1/matching/rank",
            json={
                "projectBrief": {
                    "projectTitle": "React E-commerce Store",
                    "summary": "Online storefront with React, Node.js, PostgreSQL, and Stripe checkout.",
                    "recommendedSkills": ["React", "TypeScript", "Node.js", "PostgreSQL"],
                },
                "candidates": [
                    {
                        "freelancerProfileId": "p1",
                        "deterministicScore": 82,
                        "skillScore": 90,
                        "rateFitScore": 85,
                        "availabilityScore": 90,
                        "matchedSkills": ["React", "TypeScript", "Node.js"],
                        "availabilitySummary": "Available now (40 hrs/week)",
                        "profile": {
                            "headline": "Senior React & Node.js E-commerce Engineer",
                            "bio": "Built 12 storefronts with React, Stripe, and PostgreSQL.",
                            "skills": ["React", "TypeScript", "Node.js", "PostgreSQL", "Stripe"],
                            "experienceYears": 6,
                            "hasPortfolio": True,
                            "hasGithub": True,
                        },
                    },
                    {
                        "freelancerProfileId": "p2",
                        "deterministicScore": 65,
                        "skillScore": 45,
                        "rateFitScore": 70,
                        "availabilityScore": 60,
                        "matchedSkills": ["Node.js"],
                        "availabilitySummary": "Partially available",
                        "profile": {
                            "headline": "WordPress & PHP Specialist",
                            "bio": "Focuses on brochure blogs and WooCommerce.",
                            "skills": ["PHP", "WordPress", "MySQL"],
                            "experienceYears": 2,
                            "hasPortfolio": False,
                            "hasGithub": False,
                        },
                    },
                ],
            },
        )
        assert res.status_code == 200
        data = res.json()
        assert len(data["rankings"]) == 2
        assert data["rankings"][0]["freelancerProfileId"] == "p1"
        assert 74 <= data["rankings"][0]["adjustedScore"] <= 90


def test_team_predictor_and_verification_triage():
    with TestClient(app) as client:
        solo = client.post(
            "/v1/team/predict",
            json={
                "platforms": ["website"],
                "coreFeatures": ["Landing page", "Contact form"],
                "recommendedSkills": ["React", "Tailwind CSS"],
                "totalBudget": 1800,
                "detectedProjectTracks": {"mobileApp": False, "aiMl": False},
            },
        )
        assert solo.status_code == 200
        assert solo.json()["recommendedMode"] == "SINGLE"

        team = client.post(
            "/v1/team/predict",
            json={
                "platforms": ["website", "mobile_app"],
                "coreFeatures": ["Catalog", "Cart", "Checkout", "Mobile Sync", "Admin", "Analytics", "Chat"],
                "recommendedSkills": ["React", "React Native", "Node.js", "PostgreSQL", "Docker", "Figma"],
                "totalBudget": 15000,
                "detectedProjectTracks": {
                    "mobileApp": True,
                    "aiMl": True,
                    "explicitUiUxDesign": True,
                    "explicitQaDevops": True,
                },
            },
        )
        assert team.status_code == 200
        assert team.json()["recommendedMode"] == "TEAM"

        strong = client.post(
            "/v1/verification/triage",
            json={
                "milestone": {
                    "title": "Checkout & Stripe API",
                    "acceptanceCriteria": ["Stripe checkout session endpoint works", "Webhook updates order status"],
                },
                "submission": {
                    "summary": "Implemented Stripe checkout session endpoint and webhook handler updating order status in PostgreSQL.",
                    "evidenceNotes": "Verified end-to-end with Stripe test webhooks and integration tests.",
                    "deliverableLinks": ["https://github.com/example/repo/pull/12"],
                    "attachedFiles": [{"name": "stripe-webhook-test.png"}],
                },
            },
        )
        assert strong.status_code == 200
        assert strong.json()["verdict"] == "PASS"
        assert strong.json()["needsLlmAudit"] is False

        # Prior work logs should supply valid links/files and invalid URLs should not count as artifacts
        from_logs = client.post(
            "/v1/verification/triage",
            json={
                "milestone": {
                    "title": "Stripe Webhook",
                    "acceptanceCriteria": ["Webhook updates order status"],
                },
                "submission": {
                    "summary": "Completed webhook handler and verified order status updates in staging.",
                    "deliverableLinks": ["not-a-valid-url"],
                },
                "priorWorkLogs": [
                    {
                        "summary": "Webhook integration log",
                        "deliverableLinks": ["https://github.com/example/repo/pull/99"],
                        "attachedFiles": [{"name": "webhook-pass.png"}],
                    }
                ],
            },
        )
        assert from_logs.status_code == 200
        assert from_logs.json()["verdict"] == "PASS"


def test_embedder_stopwords_and_train_validation():
    from app.models.embeddings import SemanticEmbedder

    embedder = SemanticEmbedder(backend="tfidf")
    sims = embedder.similarity_against_many("the and for", ["it is to", "do be", ""])
    assert len(sims) == 3
    assert all(0.0 <= s <= 1.0 for s in sims)
    assert sims[2] == 0.0

    with TestClient(app) as client:
        bad_train = client.post(
            "/v1/intent/train",
            json={
                "examples": [
                    {"text": "hello", "intent": "ACKNOWLEDGMENT_ONLY"},
                    {"text": "ok", "intent": "ACKNOWLEDGMENT_ONLY"},
                ]
            },
        )
        assert bad_train.status_code == 400

