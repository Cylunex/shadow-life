-- The worker claims both pending work and expired leases. The pending index
-- alone cannot cover the second arm of that OR, even when the queue is idle.
CREATE INDEX health_normalization_queue_running_idx
  ON health_normalization_queue(updated_at) WHERE state = 'running';
