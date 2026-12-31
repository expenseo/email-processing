-- The declined notice with which the bank gave a purchase back.
ALTER TABLE transactions ADD COLUMN reversed_by TEXT REFERENCES notices (id);
