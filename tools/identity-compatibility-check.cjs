// Aggregate-only read-only identity preflight. No employee values/IDs are emitted.
const path=require('node:path'),{createRequire}=require('node:module'),backend=createRequire(path.resolve(__dirname,'../backend/package.json'))
backend('dotenv').config({path:path.resolve(__dirname,'../backend/.env'),quiet:true})
const {Client}=backend('pg'),{emailKeySql}=backend(path.resolve(__dirname,'../backend/dist/common/email-identity'))
async function main(){const c=new Client({host:process.env.DB_HOST||'localhost',port:Number(process.env.DB_PORT||5432),user:process.env.DB_USERNAME||'postgres',password:process.env.DB_PASSWORD||'postgres',database:process.env.DB_DATABASE||'stock_dashboard'})
 await c.connect();try{await c.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY')
 const result=await c.query(`WITH u AS(SELECT id,${emailKeySql("email")} email FROM users),e AS(SELECT id,${emailKeySql("email")} email FROM collaborators) SELECT
 (SELECT count(*)::int FROM users WHERE octet_length(email)<>length(email)) non_ascii_user_emails,
 (SELECT count(*)::int FROM collaborators WHERE octet_length(email)<>length(email)) non_ascii_employee_emails,
 (SELECT count(*)::int FROM (SELECT email FROM u GROUP BY email HAVING count(*)>1)d) duplicate_user_groups,
 (SELECT count(*)::int FROM (SELECT email FROM e GROUP BY email HAVING count(*)>1)d) duplicate_employee_groups,
 (SELECT count(*)::int FROM u WHERE email IS NULL OR email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$') invalid_user_emails,
 (SELECT count(*)::int FROM e WHERE email IS NULL OR email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$') invalid_employee_emails,
 (SELECT count(*)::int FROM u WHERE NOT EXISTS(SELECT 1 FROM e WHERE e.email=u.email)) unlinked_users,
 (SELECT count(*)::int FROM e WHERE NOT EXISTS(SELECT 1 FROM u WHERE u.email=e.email)) unlinked_employees,
 (SELECT count(*)::int FROM u WHERE (SELECT count(*) FROM e WHERE e.email=u.email)>1) ambiguous_accounts,
 (SELECT count(*)::int FROM users a JOIN collaborators b ON ${emailKeySql("a.email")}=${emailKeySql("b.email")} WHERE (SELECT count(*) FROM collaborators c WHERE ${emailKeySql("c.email")}=${emailKeySql("a.email")})=1 AND a.division::text IS DISTINCT FROM b.division::text) unique_pair_division_mismatches,
 (SELECT count(*)::int FROM users a JOIN collaborators b ON ${emailKeySql("a.email")}=${emailKeySql("b.email")} WHERE (SELECT count(*) FROM collaborators c WHERE ${emailKeySql("c.email")}=${emailKeySql("a.email")})=1 AND a.user_group::text IS DISTINCT FROM b.collaborator_group::text) unique_pair_group_mismatches,
 (SELECT count(*)::int FROM collaborators t WHERE "responsibleManagerId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM users a WHERE a.id=t."responsibleManagerId")) orphan_managers,
 (SELECT count(*)::int FROM reservations t WHERE NOT EXISTS(SELECT 1 FROM collaborators a WHERE a.id=t."collaboratorId")) orphan_legacy_equipment,
 (SELECT count(*)::int FROM part_requests t WHERE NOT EXISTS(SELECT 1 FROM collaborators a WHERE a.id=t."collaboratorId")) orphan_part_requests,
 (SELECT count(*)::int FROM workspace_assignments t WHERE NOT EXISTS(SELECT 1 FROM collaborators a WHERE a.id=t."employeeId")) orphan_workspaces,
 (SELECT count(*)::int FROM meeting_room_reservations t WHERE NOT EXISTS(SELECT 1 FROM collaborators a WHERE a.id=t."employeeId")) orphan_meetings`)
 console.log(JSON.stringify(result.rows[0]));await c.query('ROLLBACK')
 if(Object.entries(result.rows[0]).some(([key,n])=>!['unlinked_users','unlinked_employees'].includes(key)&&n>0)){console.error('Identity enforcement requires authorized review; no rows merged or rewritten. Unlinked profiles alone are not an integrity defect.');process.exitCode=2}
 }finally{await c.end()}}
main().catch(error=>{const code=typeof error?.code==='string' && /^[A-Z0-9_]{2,32}$/.test(error.code)?error.code:'UNKNOWN';console.error('Read-only identity inspection failed ('+code+'); inspect schema/connection privately.');process.exitCode=1})
