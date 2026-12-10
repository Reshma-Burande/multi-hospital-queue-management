import json
import math
import re
from pathlib import Path
from typing import Dict, List, Optional
from sqlalchemy.orm import Session

from app.models.doctor import Doctor
from app.models.hospital import Hospital

FAQ_FILE = Path(__file__).resolve().parents[2] / "data" / "hospital_faqs.json"
STOP_WORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "can", "do", "for",
    "from", "how", "i", "in", "is", "it", "of", "on", "or", "the", "to",
    "what", "when", "where", "which", "who", "will", "with", "you", "your",
}


def _tokenize(text: str) -> List[str]:
    tokens = re.findall(r"[a-z0-9]+", text.lower())
    return [t for t in tokens if t not in STOP_WORDS and len(t) > 1]


def load_static_faqs() -> List[Dict]:
    if not FAQ_FILE.exists():
        return []
    with FAQ_FILE.open("r", encoding="utf-8") as f:
        return json.load(f)


def build_knowledge_documents(
    db: Session,
    hospital_id: Optional[int] = None,
) -> List[Dict]:
    """Combine static hospital FAQs with live SQLite hospital and doctor records."""
    docs: List[Dict] = []

    for faq in load_static_faqs():
        docs.append(
            {
                "id": faq["id"],
                "title": faq["title"],
                "category": faq["category"],
                "content": faq["content"],
            }
        )

    hosp_query = db.query(Hospital).filter(Hospital.is_active.is_(True))
    if hospital_id is not None:
        hosp_query = hosp_query.filter(Hospital.id == hospital_id)
    for h in hosp_query.all():
        docs.append(
            {
                "id": f"hospital-{h.id}",
                "title": f"{h.name} ({h.city})",
                "category": "hospital_directory",
                "content": (
                    f"{h.name} is located at {h.address} in {h.city}. "
                    f"Contact phone: {h.phone}, email: {h.email}. "
                    f"Departments: {h.departments}. "
                    f"24x7 emergency care: {'Available' if h.emergency_24x7 else 'OPD hours only'}."
                ),
            }
        )

    doc_query = db.query(Doctor)
    if hospital_id is not None:
        doc_query = doc_query.filter(Doctor.hospital_id == hospital_id)
    for d in doc_query.all():
        hosp_name = d.hospital.name if d.hospital else f"Hospital #{d.hospital_id}"
        docs.append(
            {
                "id": f"doctor-{d.id}",
                "title": f"{d.full_name} — {d.specialization}",
                "category": "doctor_directory",
                "content": (
                    f"{d.full_name} ({d.qualification}) specializes in {d.specialization} "
                    f"at {hosp_name}. OPD days: {d.available_days}, hours: {d.start_time} to {d.end_time}. "
                    f"Consultation fee: INR {d.consultation_fee}, average visit: {d.avg_consultation_mins} mins. "
                    f"Status: {'Available' if d.is_available else 'Currently unavailable'}."
                ),
            }
        )

    return docs


def retrieve_relevant_context(
    db: Session,
    query: str,
    hospital_id: Optional[int] = None,
    top_k: int = 3,
) -> List[Dict]:
    """Retrieve top-k hospital FAQ and directory chunks via TF-IDF cosine similarity."""
    documents = build_knowledge_documents(db, hospital_id=hospital_id)
    query_tokens = _tokenize(query)
    if not documents or not query_tokens:
        return []

    tokenized_docs = [_tokenize(f"{d['title']} {d['content']}") for d in documents]
    num_docs = len(documents)

    doc_freq: Dict[str, int] = {}
    for toks in tokenized_docs:
        for term in set(toks):
            doc_freq[term] = doc_freq.get(term, 0) + 1

    def tfidf_vector(tokens: List[str]) -> Dict[str, float]:
        tf: Dict[str, int] = {}
        for tok in tokens:
            tf[tok] = tf.get(tok, 0) + 1
        vec: Dict[str, float] = {}
        total = max(len(tokens), 1)
        for term, count in tf.items():
            idf = math.log((1 + num_docs) / (1 + doc_freq.get(term, 0))) + 1.0
            vec[term] = (count / total) * idf
        return vec

    q_vec = tfidf_vector(query_tokens)
    q_norm = math.sqrt(sum(v * v for v in q_vec.values())) or 1.0

    scored: List[Dict] = []
    for doc, doc_tokens in zip(documents, tokenized_docs):
        d_vec = tfidf_vector(doc_tokens)
        d_norm = math.sqrt(sum(v * v for v in d_vec.values())) or 1.0
        dot = sum(q_vec[t] * d_vec.get(t, 0.0) for t in q_vec)
        score = round(dot / (q_norm * d_norm), 4)
        if score > 0:
            scored.append({**doc, "score": score})

    scored.sort(key=lambda item: item["score"], reverse=True)
    return scored[:top_k]
