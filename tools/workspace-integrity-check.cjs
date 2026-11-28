// Read-only pre-migration check. Only aggregate counts and catalog definitions are printed.
const path=require('node:path'),{createRequire}=require('node:module')
const backend=createRequire(path.resolve(__dirname,'../backend/package.json'))
backend('dotenv').config({path:path.resolve(__dirname,'../backend/.env'),quiet:true})
const {Client}=backend('pg')
async function main(){
 const db=new Client({host:process.env.DB_HOST||'localhost',port:Number(process.env.DB_PORT||5432),user:process.env.DB_USERNAME||'postgres',password:process.env.DB_PASSWORD||'postgres',database:process.env.DB_DATABASE||'stock_dashboard'})
 await db.connect()
 try{
 await db.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY')
 let incompatible=false
 for(const table of ['workspace_assignments','workspace_change_requests']){
 const result=await db.query(`SELECT count(*)::int AS rows,
 count(*) FILTER(WHERE NOT EXISTS(SELECT 1 FROM collaborators c WHERE c.id=t."employeeId"))::int AS orphan_employee,
 count(*) FILTER(WHERE NOT EXISTS(SELECT 1 FROM office_workspaces w WHERE w.id=t."workspaceId"))::int AS orphan_workspace,
 count(*) FILTER(WHERE NOT EXISTS(SELECT 1 FROM users u WHERE u.id=t."createdBy"))::int AS orphan_creator,
 count(*) FILTER(WHERE mode NOT IN ('FULL_ONSITE','HYBRID') OR "endDate"<"startDate" OR NOT ((mode='FULL_ONSITE' AND "referenceMonday" IS NULL AND "officeWeek" IS NULL) OR (mode='HYBRID' AND "referenceMonday" IS NOT NULL AND EXTRACT(ISODOW FROM "referenceMonday")=1 AND "officeWeek" IS NOT NULL AND "officeWeek" IN ('A','B'))))::int AS invalid_schedule
 FROM ${table} t`)
 const duplicates=await db.query(`SELECT count(*)::int AS groups FROM (SELECT 1 FROM ${table} WHERE NOT cancelled GROUP BY "employeeId","workspaceId",mode,"startDate","endDate","referenceMonday","officeWeek" HAVING count(*)>1) d`)
 const counts={...result.rows[0],duplicate_active_groups:duplicates.rows[0].groups};console.log(JSON.stringify({table,counts}));incompatible ||= Object.entries(counts).some(([key,value])=>key!=='rows'&&value>0)
 const catalog=await db.query('SELECT contype,pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid=to_regclass($1)',[table]);console.log(JSON.stringify({table,constraints:catalog.rows}));const indexes=await db.query('SELECT indexdef FROM pg_indexes WHERE schemaname=current_schema() AND tablename=$1',[table]);console.log(JSON.stringify({table,indexes:indexes.rows}))
 }
 const refs=await db.query(`SELECT
 (SELECT count(*)::int FROM workspace_change_requests t WHERE ("currentAssignmentId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM workspace_assignments a WHERE a.id=t."currentAssignmentId")) OR ("approverId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM users u WHERE u.id=t."approverId")) OR status NOT IN ('PENDING','APPROVED','REJECTED','CANCELLED')) AS invalid_request,
 (SELECT count(*)::int FROM workspace_assignment_audit t WHERE NOT EXISTS(SELECT 1 FROM workspace_assignments a WHERE a.id=t."assignmentId") OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=t."actorId")) AS orphan_audit,
 (SELECT count(*)::int FROM collaborators t WHERE "responsibleManagerId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM users u WHERE u.id=t."responsibleManagerId")) AS orphan_manager`)
 console.log(JSON.stringify({references:refs.rows[0]}));incompatible ||= Object.values(refs.rows[0]).some(n=>n>0)
 await db.query('ROLLBACK')
 if(incompatible){console.error('Incompatible records detected; stop and obtain an authorized data review. No repair performed.');process.exitCode=2}
 }finally{await db.end()}
}
main().catch(()=>{console.error('Read-only schema inspection failed; verify connection and schema privately. No application data repair performed.');process.exitCode=1})
