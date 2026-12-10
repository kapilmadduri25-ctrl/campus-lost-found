#!/usr/bin/env node
/**
 * Fills a clean database with the data used for a demonstration or a viva.
 *
 *   npm run seed:demo
 *   npm run seed:demo -- --reset     (empty the tables first)
 *
 * Refuses to run in production. Safe to re-run: with --reset it clears and rebuilds, without
 * it, it stops if the board already has items, so a demo cannot silently double up.
 */
require('dotenv').config();
const bcrypt = require('bcryptjs');
const { query, connectDB, closeDB } = require('../src/config/db');
const users = require('../src/db/users');
const items = require('../src/db/items');
const claims = require('../src/db/claims');
const notifications = require('../src/db/notifications');
const auditLogs = require('../src/db/auditLogs');

const STUDENT_PASSWORD = 'Password@123';

const STUDENTS = [
  { name: 'Arjun Rao', email: 'arjun@saiuniversity.edu.in', department: 'Computer Science' },
  { name: 'Meera Iyer', email: 'meera@saiuniversity.edu.in', department: 'Design' },
  { name: 'Rahul Menon', email: 'rahul@saiuniversity.edu.in', department: 'Mechanical' },
  { name: 'Sneha Kulkarni', email: 'sneha@saiuniversity.edu.in', department: 'Economics' },
  { name: 'Vikram Singh', email: 'vikram@saiuniversity.edu.in', department: 'Physics' },
];

// title, category, type, location, daysAgo, reporterIndex, status, private detail
const LISTINGS = [
  ['Black Dell Inspiron Laptop', 'Electronics', 'found', 'Main Library', 2, 0, 'active', 'Serial number ends 8821, blue sticker on the lid'],
  ['Navy Blue Water Bottle', 'Other', 'lost', 'Sports Complex', 3, 1, 'active', 'Dented base, name written under the cap'],
  ['Data Structures Notes', 'Books & Notes', 'lost', 'Block A - Academic', 5, 2, 'active', 'Spiral notebook, Units 3 to 5'],
  ['Hostel Room Keys', 'Keys', 'found', 'Hostel Block', 1, 1, 'active', 'Two keys on a red keyring'],
  ['Brown Leather Wallet', 'Wallet & Cards', 'found', 'Bus Stop', 4, 0, 'active', 'Metro card inside, initials inside the flap'],
  ['Yonex Badminton Racket', 'Sports Equipment', 'found', 'Sports Complex', 6, 2, 'active', 'Black cover, grip replaced recently'],
  ['Student ID Card', 'ID Card', 'found', 'Cafeteria', 1, 3, 'active', 'Blue lanyard, photograph intact'],
  ['Grey Hoodie', 'Clothing', 'found', 'Computer Lab 1', 7, 4, 'active', 'Size M, left on a chair'],
  ['Black Sunglasses', 'Accessories', 'found', 'Auditorium', 8, 2, 'active', 'Hard case included'],
  ['Grey Folding Umbrella', 'Other', 'lost', 'Auditorium', 9, 0, 'active', 'Wooden handle, small tear on the canopy'],
  ['Physics Lab Manual', 'Books & Notes', 'lost', 'Block B - Academic', 10, 4, 'active', 'Handwritten notes in the margins'],
  ['Logitech Wireless Mouse', 'Electronics', 'found', 'Computer Lab 2', 11, 3, 'active', 'USB receiver taped to the underside'],
  ['Navy Backpack', 'Bags', 'found', 'Parking Area', 12, 1, 'active', 'Laptop sleeve inside, broken zip pull'],
  ['Silver Wristwatch', 'Accessories', 'lost', 'Main Library', 13, 3, 'active', 'Scratched strap, stops sometimes'],
  ['Blue Cap', 'Clothing', 'found', 'Sports Complex', 14, 4, 'active', 'Faded logo on the front'],
  ['Scientific Calculator', 'Electronics', 'found', 'Block C - Academic', 15, 2, 'active', 'Name scratched off the back'],
  ['Waterproof Cycle Cover', 'Other', 'lost', 'Parking Area', 16, 0, 'active', 'Black cover with a drawstring'],
  ['Wireless Earbuds Case', 'Electronics', 'found', 'Cafeteria', 17, 1, 'active', 'White case, no earbuds inside'],
  ['Lab Coat', 'Clothing', 'found', 'Block B - Academic', 18, 3, 'active', 'Size L, name tag removed'],
  ['Reading Glasses', 'Accessories', 'found', 'Main Library', 19, 4, 'active', 'Thin gold frame, in a cloth pouch'],
  ['Tennis Ball Tube', 'Sports Equipment', 'lost', 'Sports Complex', 20, 2, 'active', 'Three balls, tube has a crack'],
  ['Laptop Charger', 'Electronics', 'found', 'Block A - Academic', 21, 0, 'active', 'Dell 65W, cable slightly frayed'],
  ['Bus Pass', 'Wallet & Cards', 'lost', 'Bus Stop', 22, 1, 'active', 'Route 24, photograph worn'],
  ['Grey Sweatshirt', 'Clothing', 'found', 'Hostel Block', 23, 4, 'active', 'Size S, no name'],
  ['Spiral Sketchbook', 'Books & Notes', 'found', 'Block C - Academic', 24, 3, 'active', 'Half filled with pencil sketches'],
  ['Bicycle Lock Key', 'Keys', 'lost', 'Parking Area', 25, 0, 'active', 'Small brass key on a green tag'],
  ['Pink Lunch Box', 'Other', 'found', 'Cafeteria', 26, 2, 'active', 'Two containers, name sticker peeled'],
  ['Football Boots', 'Sports Equipment', 'found', 'Sports Complex', 27, 4, 'active', 'Size 9, studs worn'],
  ['Pending: Unverified Watch', 'Accessories', 'found', 'Main Library', 1, 1, 'pending', 'Silver strap, waiting for review'],
  ['Pending: Blue Cap Duplicate', 'Clothing', 'found', 'Sports Complex', 2, 2, 'pending', 'Looks like a duplicate of another cap post'],
];

const DEMO_IMAGES = [
  'item-1795253933667-401853056.png',
  'item-1795253963165-191932443.png',
  'item-1795254061116-872121529.png',
  'item-1795254156168-24385527.png',
  'item-1795254371422-115908517.png',
  'item-1795254448688-655562611.png',
  'item-1795254775553-35467485.png',
  'item-1795254828683-926295454.png',
  'item-1795255001642-328356657.png',
  'item-1795255074004-123668943.png',
];

async function clear() {
  // children first, so foreign keys never block the reset
  for (const table of ['audit_logs', 'item_flags', 'notifications', 'claims', 'email_verifications', 'password_resets', 'items', 'users']) {
    await query(`delete from ${table}`);
  }
}

async function main() {
  const reset = process.argv.includes('--reset');

  if (process.env.NODE_ENV === 'production') {
    console.error('[seed:demo] refusing to run with NODE_ENV=production.');
    console.error('[seed:demo] demo data includes known passwords and must never reach a live site.');
    process.exit(1);
  }

  const adminEmail = process.env.ADMIN_EMAIL || 'admin@saiuniversity.edu.in';
  const adminPassword = process.env.ADMIN_PASSWORD || 'Admin@12345';

  await connectDB();

  const { rows } = await query('select count(*)::int as count from items');
  if (rows[0].count > 0 && !reset) {
    console.log(`[seed:demo] the board already has ${rows[0].count} items.`);
    console.log('[seed:demo] run "npm run seed:demo -- --reset" to clear and rebuild it.');
    await closeDB();
    return;
  }
  if (reset) {
    console.log('[seed:demo] --reset given: clearing every table');
    await clear();
  }

  const hash = await bcrypt.hash(STUDENT_PASSWORD, 10);
  const admin = await users.createUser({
    name: 'Rupa Sah', email: adminEmail, password: await bcrypt.hash(adminPassword, 10),
    role: 'admin', department: 'Administration', emailVerified: true,
  });

  const students = [];
  for (const student of STUDENTS) {
    students.push(await users.createUser({ ...student, password: hash, emailVerified: true }));
  }

  const created = [];
  for (const [title, category, type, location, daysAgo, reporterIndex, status, privateDetail] of LISTINGS) {
    const date = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
    const item = await items.createItem({
      title,
      description: `${title} — reported ${type} at ${location}. Please check the details and claim it with proof of ownership if it is yours.`,
      descriptionPrivate: privateDetail,
      category,
      type,
      location,
      dateLostOrFound: date,
      reporter: students[reporterIndex]._id,
      status,
    });
    created.push(item);
  }

  // attach the images the repository already ships, so the demo board is not all placeholders
  for (let i = 0; i < DEMO_IMAGES.length && i < created.length; i += 1) {
    await query('update items set image_url = $2 where id = $1', [created[i]._id, `/uploads/${DEMO_IMAGES[i]}`]);
  }

  const openItems = created.filter((item) => item.status === 'active');
  const claimOn = (index, claimant, status, note) => claims.create({
    item: openItems[index]._id,
    claimant: students[claimant]._id,
    message: 'This belongs to me. I can describe the details that are not shown publicly.',
    proof: 'I have the purchase receipt and can describe the private marking on it.',
  }).then(async (claim) => {
    if (status !== 'pending') {
      await query(
        `update claims set status = $2, decision_note = $3, reviewed_by = $4, reviewed_at = now() where id = $1`,
        [claim._id || claim.id, status, note, students[0]._id]
      );
    }
    return claim;
  });

  await claimOn(0, 1, 'pending', null);
  await claimOn(4, 3, 'pending', null);
  await claimOn(6, 2, 'pending', null);
  await claimOn(11, 0, 'approved', 'Serial number and receipt match.');
  await claimOn(12, 4, 'approved', 'Described the contents correctly.');
  await claimOn(8, 1, 'rejected', 'The description did not match the item.');

  for (const item of created.slice(0, 6)) {
    await notifications.create({
      user: item.reporter._id,
      type: 'status',
      message: `Your listing "${item.title}" is live on the board.`,
      item: item._id,
    });
  }

  await auditLogs.create({
    actorId: admin._id, actorName: admin.name, action: 'demo.seeded',
    entityType: 'system', entityId: null, metadata: { items: created.length, students: students.length },
  });

  console.log('\n[seed:demo] done');
  console.log(`  admin    : ${adminEmail} / ${adminPassword}`);
  console.log(`  students : ${STUDENTS.length} accounts, password ${STUDENT_PASSWORD}`);
  console.log(`  listings : ${created.length} (${created.filter((i) => i.status === 'pending').length} awaiting moderation)`);
  console.log('  claims   : 3 pending, 2 approved, 1 rejected');
  console.log(`\n  first student: ${STUDENTS[0].email} / ${STUDENT_PASSWORD}`);

  await closeDB();
}

main().catch(async (err) => {
  console.error('[seed:demo] failed:', err.message);
  await closeDB().catch(() => {});
  process.exit(1);
});
