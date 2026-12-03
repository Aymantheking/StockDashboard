// Catalog-only compatibility preflight. Never imports AppModule or runs migrations.
const path=require('node:path'),{createRequire}=require('node:module')
const backend=createRequire(path.resolve(__dirname,'../backend/package.json'))
backend('dotenv').config({path:path.resolve(__dirname,'../backend/.env'),quiet:true})
const {DataSource}=backend('typeorm')
const {assertLegacySchemaCompatibility}=backend(path.resolve(__dirname,'../backend/dist/database/legacy-schema-contract'))
async function main(){
 const db=new DataSource({type:'postgres',host:process.env.DB_HOST||'localhost',port:Number(process.env.DB_PORT||5432),username:process.env.DB_USERNAME||'postgres',password:process.env.DB_PASSWORD||'postgres',database:process.env.DB_DATABASE||'stock_dashboard',entities:[],synchronize:false,migrationsRun:false,installExtensions:false})
 let q
 try{
  await db.initialize();q=db.createQueryRunner();await q.startTransaction('REPEATABLE READ');await q.query('SET TRANSACTION READ ONLY')
  await assertLegacySchemaCompatibility(q)
  const counts=(await q.query(`SELECT count(*) FILTER(WHERE "totalQuantity"=0 AND quantity>0)::int AS legacy_quantity_rows,count(*) FILTER(WHERE reference ~* '^(PUR|PURCHASE)-[0-9]+$')::int AS generated_reference_rows FROM parts`))[0]
  console.log(JSON.stringify({supportedLegacySchema:true,startupCompatibility:counts}))
  if(Object.values(counts).some(count=>count>0)){console.error('Legacy startup conversion candidates require an authorized maintenance plan before upgrade; no repair performed.');process.exitCode=2}
  else process.stdout.write('Read-only compatibility checks passed. No application data modified.\n')
 }finally{if(q?.isTransactionActive)await q.rollbackTransaction();if(q)await q.release();if(db.isInitialized)await db.destroy()}
}
main().catch(error=>{console.error(error.message.startsWith('Incompatible legacy schema:')?error.message:'Read-only legacy compatibility check failed; inspect connection/schema privately. No repair performed.');process.exitCode=1})
