import { createHash, randomBytes } from 'node:crypto';

const key = randomBytes(32).toString('hex');
const digest = createHash('sha256').update(key).digest('hex');
console.log('Shop access key (keep private, enter only on your shop browser):\n' + key);
console.log('\nValue for the Apps Script property SHOP_KEY_SHA256:\n' + digest);
