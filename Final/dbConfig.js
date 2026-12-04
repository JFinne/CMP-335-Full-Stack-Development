/*
 * dbConfig.js - MySQL connection settings, read from the .env file
 * ==================================================================
 * app.js and every script in Setup/ get their database settings from
 * here instead of typing the password into each file. The real values
 * live in Final/.env, which .gitignore keeps out of GitHub, so the
 * password is never published with the code.
 *
 * process.loadEnvFile() is built into Node (version 20.12 and newer). It
 * reads lines like DB_PASSWORD=secret from the file and puts them on
 * process.env, so process.env.DB_PASSWORD is "secret".
 *
 * Usage:
 *   const dbConfig = require('./dbConfig');        // from app.js
 *   const dbConfig = require('../dbConfig');       // from Setup/
 *   mysql.createConnection(dbConfig);
 */
const path = require('path');

// __dirname is the Final folder, so this finds Final/.env no matter which
// folder node was started from.
try {
  process.loadEnvFile(path.join(__dirname, '.env'));
} catch (err) {
  console.error('Could not read Final/.env. Copy .env.example to .env and fill in your MySQL password.');
  throw err;
}

module.exports = {
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || 'registrar'
};
