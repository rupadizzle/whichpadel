// D1 look-alike on node's built-in SQLite, so tests run the real SQL.
import { DatabaseSync } from 'node:sqlite';
export function d1(){
  const db = new DatabaseSync(':memory:');
  const stmt = (sql, args=[]) => ({
    sql, bind:(...a)=>stmt(sql, a),
    async run(){ db.prepare(sql).run(...args); return {success:true}; },
    async first(){ return db.prepare(sql).get(...args) || null; },
    async all(){ return {results:db.prepare(sql).all(...args)}; },
  });
  return {prepare:sql=>stmt(sql), async batch(ss){ db.exec('BEGIN'); try{ for(const s of ss) await s.run(); db.exec('COMMIT'); }catch(e){ db.exec('ROLLBACK'); throw e; } }, q:(sql,...a)=>db.prepare(sql).all(...a)};
}
