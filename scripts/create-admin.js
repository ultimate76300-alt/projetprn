const bcrypt = require('bcryptjs');
const { db } = require('../db');

const ADMIN_USERNAME = 'admin76';
const ADMIN_EMAIL = 'admin@burnhubs.local';
const ADMIN_PASSWORD = 'admin';

console.log('Création du compte admin...');

const existing = db
  .prepare('SELECT id FROM users WHERE username = ? COLLATE NOCASE')
  .get(ADMIN_USERNAME);

if (existing) {
  console.log('⚠️  Compte admin existe déjà, mise à jour du rôle...');
  db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(existing.id);
  console.log('✓ Rôle admin mis à jour.');
} else {
  const password_hash = bcrypt.hashSync(ADMIN_PASSWORD, 10);
  const info = db
    .prepare(
      "INSERT INTO users (username, email, password_hash, role) VALUES (?, ?, ?, 'admin')"
    )
    .run(ADMIN_USERNAME, ADMIN_EMAIL, password_hash);
  console.log('✓ Compte admin créé :', {
    id: info.lastInsertRowid,
    username: ADMIN_USERNAME,
    email: ADMIN_EMAIL,
  });
}

console.log('\nConnexion :');
console.log('  Username:', ADMIN_USERNAME);
console.log('  Password:', ADMIN_PASSWORD);
