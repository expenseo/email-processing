-- Categories belong to each user. The rest of the tables keep using the name.
CREATE TABLE categories (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  user_id TEXT NOT NULL REFERENCES users (id),
  name TEXT NOT NULL,
  icon TEXT NOT NULL,
  UNIQUE (user_id, name)
);

-- The ones everybody starts with, for the users already here and for new ones.
INSERT INTO categories (user_id, name, icon) SELECT id, 'Mercado', 'cart' FROM users;
INSERT INTO categories (user_id, name, icon) SELECT id, 'Hogar', 'house' FROM users;
INSERT INTO categories (user_id, name, icon) SELECT id, 'Restaurantes', 'fork' FROM users;
INSERT INTO categories (user_id, name, icon) SELECT id, 'Transporte', 'car' FROM users;
INSERT INTO categories (user_id, name, icon) SELECT id, 'Salud', 'heart' FROM users;
INSERT INTO categories (user_id, name, icon) SELECT id, 'Otros', 'dots' FROM users;
CREATE TRIGGER categories_of_new_user AFTER INSERT ON users
BEGIN
  INSERT INTO categories (user_id, name, icon) VALUES (NEW.id, 'Mercado', 'cart');
  INSERT INTO categories (user_id, name, icon) VALUES (NEW.id, 'Hogar', 'house');
  INSERT INTO categories (user_id, name, icon) VALUES (NEW.id, 'Restaurantes', 'fork');
  INSERT INTO categories (user_id, name, icon) VALUES (NEW.id, 'Transporte', 'car');
  INSERT INTO categories (user_id, name, icon) VALUES (NEW.id, 'Salud', 'heart');
  INSERT INTO categories (user_id, name, icon) VALUES (NEW.id, 'Otros', 'dots');
END;
