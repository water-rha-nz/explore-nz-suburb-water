-- The worker inserts Claude review verdicts (ai_reviews): it needs the id sequence too (sequences created after the worker
-- role's first grant aren't covered by it).
grant usage, select on sequence public.ai_reviews_id_seq to worker;
