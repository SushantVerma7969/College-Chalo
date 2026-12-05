export const demoGates = [3];

const pickups = [
  [6, 'GBP Crest', 27],
  [7, 'Modern Valley', 19],
  [8, 'Amarya', 12],
];

const profiles = [
  [1, 'Meera', 'Faculty', 'Woman', 'Demo silver hatchback · DEMO 1', 0],
  [2, 'Priya', 'Faculty', 'Woman', 'Demo white hatchback · DEMO 2', 0],
  [3, 'Simran', 'Student', 'Woman', 'Demo blue hatchback · DEMO 3', 0],
  [4, 'Kabir', 'Student', 'Man', 'Demo red hatchback · DEMO 4', 0],
  [5, 'Aman', 'Staff', 'Man', 'Demo grey hatchback · DEMO 5', 0],
  [6, 'Noor', 'Staff', 'Undisclosed', '', 1],
];

const sampleRides = [
  [1, 480, 2, 'Faculty'],
  [3, 485, 2, 'Student'],
  [5, 490, 2, 'Staff'],
];

export function seedPrototype(db, approvedUntil) {
  db.exec('DELETE FROM pickup; CREATE TABLE prototype_day (day TEXT PRIMARY KEY)');
  const insertPoint = db.prepare("INSERT INTO pickup(id,name,minutes,corridor) VALUES(?,?,?,'Corridor A')");
  for (const pickup of pickups) insertPoint.run(...pickup);

  // Coordinates are placeholders for these fictional records. The public demo never requests GPS.
  const insertLocation = db.prepare('INSERT INTO stop_location(stop,latitude,longitude) VALUES(?,0,0)');
  for (const id of [...pickups.map(([id]) => id), ...demoGates]) insertLocation.run(id);

  const insertMember = db.prepare(`INSERT INTO member
    (id,name,role,woman,mail,affiliation,adult,driver_until,vehicle_until,vehicle,mod,declaration,share_declaration)
    VALUES(?,?,?,?,1,1,1,?,?,?,?,?,?)`);
  for (const [id, name, role, declaration, vehicle, moderator] of profiles) {
    const expiry = vehicle ? approvedUntil : '';
    insertMember.run(id,name,role,Number(declaration==='Woman'),expiry,expiry,vehicle,moderator,
      declaration,Number(declaration!=='Undisclosed'));
  }

  const insertMeetingPoint = db.prepare('INSERT INTO meeting_point(stop,instruction) VALUES(?,?)');
  for (const [id, name] of pickups) insertMeetingPoint.run(id, `Demo meeting point at ${name}.`);
  insertMeetingPoint.run(demoGates[0], 'Demo meeting point at CU Gate No. 2.');
}

export function ensureSampleRides(db, date) {
  if (db.prepare('SELECT 1 FROM prototype_day WHERE day=?').get(date)) return;
  const insert = db.prepare(`INSERT INTO ride(driver,a,b,day,minute,capacity,roles,women,vehicle_type)
    SELECT ?,?,?,?,?,?,?,0,'Car'
    WHERE NOT EXISTS (SELECT 1 FROM ride WHERE driver=? AND day=?)`);
  for (const [driver, minute, seats, role] of sampleRides) {
    insert.run(driver,pickups[0][0],demoGates[0],date,minute,seats,role,driver,date);
  }
  db.prepare('INSERT INTO prototype_day(day) VALUES(?)').run(date);
}
