/**
 * HAFIZ NUTS - database tables and first-run catalog seed.
 *
 * `lib/catalog.ts` seeds the products table once. After that the database is
 * the source of truth for products, prices and stock.
 */
import type { Pool, PoolConnection } from "mysql2/promise";

import { BUNDLES, PRODUCTS } from "@/lib/catalog";
import { SEED_LINES } from "@/lib/lines";
import { SEED_REVIEWS } from "@/lib/reviews";

const OPTIONS = "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4";

const TABLES = [
  `CREATE TABLE IF NOT EXISTS products (
    id VARCHAR(64) PRIMARY KEY,
    kind VARCHAR(10) NOT NULL,
    line VARCHAR(10) NULL,
    name VARCHAR(120) NOT NULL,
    slug VARCHAR(120) NOT NULL UNIQUE,
    size VARCHAR(30) NOT NULL,
    price INT NOT NULL,
    description TEXT NOT NULL,
    image VARCHAR(255) NULL,
    image_candidates VARCHAR(255) NOT NULL DEFAULT '',
    stock INT NULL,
    in_stock TINYINT NOT NULL DEFAULT 1,
    featured TINYINT NOT NULL DEFAULT 0,
    active TINYINT NOT NULL DEFAULT 1,
    sort INT NOT NULL DEFAULT 0,
    unit_id VARCHAR(64) NULL,
    unit_count INT NULL
  ) ${OPTIONS}`,

  `CREATE TABLE IF NOT EXISTS product_lines (
    id VARCHAR(10) PRIMARY KEY,
    name VARCHAR(80) NOT NULL,
    intro VARCHAR(255) NOT NULL DEFAULT '',
    anchor VARCHAR(90) NOT NULL,
    sort INT NOT NULL DEFAULT 0
  ) ${OPTIONS}`,

  `CREATE TABLE IF NOT EXISTS reviews (
    id INT AUTO_INCREMENT PRIMARY KEY,
    quote TEXT NOT NULL,
    name VARCHAR(80) NOT NULL,
    city VARCHAR(60) NOT NULL DEFAULT '',
    rating TINYINT NOT NULL DEFAULT 5,
    active TINYINT NOT NULL DEFAULT 1,
    sort INT NOT NULL DEFAULT 0
  ) ${OPTIONS}`,

  `CREATE TABLE IF NOT EXISTS customers (
    id INT AUTO_INCREMENT PRIMARY KEY,
    phone VARCHAR(20) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(160) NOT NULL DEFAULT '',
    city VARCHAR(60) NOT NULL DEFAULT '',
    address VARCHAR(300) NOT NULL DEFAULT '',
    created_at DATETIME NOT NULL
  ) ${OPTIONS}`,

  `CREATE TABLE IF NOT EXISTS orders (
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_no VARCHAR(20) NULL UNIQUE,
    token CHAR(32) NOT NULL UNIQUE,
    idem_key VARCHAR(64) NOT NULL UNIQUE,
    customer_id INT NOT NULL,
    name VARCHAR(100) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    email VARCHAR(160) NOT NULL DEFAULT '',
    city VARCHAR(60) NOT NULL,
    address VARCHAR(300) NOT NULL,
    notes VARCHAR(300) NOT NULL DEFAULT '',
    payment_method VARCHAR(12) NOT NULL,
    payment_status VARCHAR(10) NOT NULL,
    txn_id VARCHAR(40) NULL UNIQUE,
    status VARCHAR(12) NOT NULL,
    subtotal INT NOT NULL,
    delivery_fee INT NOT NULL,
    total INT NOT NULL,
    ip_hash CHAR(64) NOT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    INDEX (created_at),
    INDEX (status),
    INDEX (customer_id),
    INDEX (ip_hash, created_at)
  ) ${OPTIONS}`,

  /* Name, size and price are copied so later edits don't rewrite history. */
  `CREATE TABLE IF NOT EXISTS order_items (
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_id INT NOT NULL,
    product_id VARCHAR(64) NOT NULL,
    name VARCHAR(120) NOT NULL,
    size VARCHAR(30) NOT NULL,
    unit_price INT NOT NULL,
    quantity INT NOT NULL,
    stock_id VARCHAR(64) NULL,
    stock_qty INT NOT NULL DEFAULT 0,
    INDEX (order_id)
  ) ${OPTIONS}`,

  /* Product photos uploaded in the admin; kept here so redeploys keep them. */
  `CREATE TABLE IF NOT EXISTS media (
    id INT AUTO_INCREMENT PRIMARY KEY,
    product_id VARCHAR(64) NOT NULL,
    data MEDIUMBLOB NOT NULL,
    created_at DATETIME NOT NULL
  ) ${OPTIONS}`,

  /* One row per browser per day, for live visitors and daily totals. */
  `CREATE TABLE IF NOT EXISTS visits (
    vid CHAR(32) NOT NULL,
    day DATE NOT NULL,
    path VARCHAR(120) NOT NULL,
    seen_at DATETIME NOT NULL,
    PRIMARY KEY (vid, day),
    INDEX (seen_at)
  ) ${OPTIONS}`,

  `CREATE TABLE IF NOT EXISTS order_events (
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_id INT NOT NULL,
    actor VARCHAR(100) NOT NULL,
    action VARCHAR(255) NOT NULL,
    created_at DATETIME NOT NULL,
    INDEX (order_id)
  ) ${OPTIONS}`,

  `CREATE TABLE IF NOT EXISTS admins (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(40) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    pass_hash VARCHAR(200) NOT NULL,
    active TINYINT NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL
  ) ${OPTIONS}`,

  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash CHAR(64) PRIMARY KEY,
    admin_id INT NULL,
    fingerprint CHAR(64) NOT NULL,
    expires_at DATETIME NOT NULL
  ) ${OPTIONS}`,

  `CREATE TABLE IF NOT EXISTS throttle (
    k VARCHAR(100) PRIMARY KEY,
    hits INT NOT NULL,
    window_start DATETIME NOT NULL
  ) ${OPTIONS}`,
];

/** Which single jar each bundle is made of, for stock and true savings. */
const BUNDLE_UNITS: Record<string, string> = {
  "bundle-6x100g": "hn-mix-100g",
  "bundle-3x200g": "hn-mix-200g",
  "bundle-2x500g": "hn-mix-500g",
};

export async function migrate(pool: Pool): Promise<void> {
  for (const statement of TABLES) await pool.query(statement);

  /* All products or none, so a half-finished seed is retried in full. */
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await seed(connection);
    await seedExtras(connection);
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

/*
 * Ranges and reviews came later, so they are seeded apart from the products.
 * Fixed ids with INSERT IGNORE keep admin edits; nothing here is ever deleted,
 * the admin only hides.
 */
async function seedExtras(connection: PoolConnection): Promise<void> {
  for (const [sort, line] of SEED_LINES.entries()) {
    await connection.query(
      "INSERT IGNORE INTO product_lines (id, name, intro, anchor, sort) VALUES (?, ?, ?, ?, ?)",
      [line.id, line.name, line.intro, line.anchor, sort],
    );
  }
  for (const [index, review] of SEED_REVIEWS.entries()) {
    await connection.query(
      "INSERT IGNORE INTO reviews (id, quote, name, city, rating, sort) VALUES (?, ?, ?, ?, ?, ?)",
      [index + 1, review.quote, review.name, review.city, review.rating, index],
    );
  }
}

async function seed(connection: PoolConnection): Promise<void> {
  const [countRows] = await connection.query("SELECT COUNT(*) AS n FROM products");
  if ((countRows as { n: number }[])[0].n > 0) return;

  let sort = 0;
  for (const product of PRODUCTS) {
    await connection.query(
      `INSERT IGNORE INTO products
        (id, kind, line, name, slug, size, price, description, image_candidates, in_stock, featured, sort)
       VALUES (?, 'jar', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        product.id,
        product.line,
        product.name,
        product.slug,
        product.size,
        product.pricePkr,
        product.description,
        product.imageCandidates.join(","),
        product.inStock ? 1 : 0,
        product.featured ? 1 : 0,
        sort++,
      ],
    );
  }

  for (const bundle of BUNDLES) {
    await connection.query(
      `INSERT IGNORE INTO products
        (id, kind, name, slug, size, price, description, image_candidates, sort, unit_id, unit_count)
       VALUES (?, 'bundle', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        bundle.id,
        bundle.title,
        bundle.slug,
        `${bundle.unitCount} × ${bundle.unitSize}`,
        bundle.pricePkr,
        bundle.pack,
        bundle.imageCandidates.join(","),
        sort++,
        BUNDLE_UNITS[bundle.id] ?? null,
        bundle.unitCount,
      ],
    );
  }
}
