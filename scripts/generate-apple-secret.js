// generate-apple-secret.js
// Chạy: node generate-apple-secret.js
const jwt = require('jsonwebtoken');
const fs = require('fs');

const privateKey = fs.readFileSync('./AuthKey_XXXXXXXXXX.p8'); // Đường dẫn đến file private key tải từ Apple Console 

const secret = jwt.sign({}, privateKey, {
  algorithm: 'ES256',
  expiresIn: '180d',        // max 6 tháng
  issuer: 'TEAM_ID',        // Team ID từ Apple Console
  subject: 'com.yourcompany.appname.service', // Services ID
  audience: 'https://appleid.apple.com',
  header: {
    alg: 'ES256',
    kid: 'KEY_ID',           // Key ID từ Apple Console
  },
});

console.log(secret);