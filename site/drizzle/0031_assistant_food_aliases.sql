CREATE TABLE assistant_food_aliases (
 alias TEXT PRIMARY KEY NOT NULL,
 food_id TEXT NOT NULL REFERENCES favorite_foods(id) ON DELETE CASCADE
);
