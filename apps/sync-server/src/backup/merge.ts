import type Database from "better-sqlite3";
import type { SyncEntry } from "@better-eh/core";
import { mergeTagPicks } from "@better-eh/core/tag-picks";
import { siteHosts } from "../sites.ts";

function latest(db: Database.Database, site: string) {
  return Number(db.prepare("SELECT coalesce(max(revision),0) FROM records WHERE site=?").pluck().get(site));
}

function combine(existing: SyncEntry, backup: SyncEntry) {
  if (existing && backup && "groups" in existing && "groups" in backup) {
    const names = new Set(existing.groups.map((item) => item.name));
    return { groups: [...existing.groups, ...backup.groups.filter((item) => !names.has(item.name))] };
  }
  if (existing && backup && "picks" in existing && "picks" in backup) {
    return mergeTagPicks(existing, backup);
  }
  return existing;
}

function restoreLists(db: Database.Database, site: string) {
  let revision = latest(db, site);
  const duplicates = db
    .prepare<
      [string],
      {
        /**
         * 同步集合。
         */
        collection: string;
        /**
         * 资源键。
         */
        key: string;
        /**
         * 现有数据。
         */
        old: string;
        /**
         * 导入数据。
         */
        incoming: string;
      }
    >(`
    SELECT collection,key,r.value AS old,b.value AS incoming FROM records r
    JOIN incoming.records b USING(site,collection,key)
    WHERE site=? AND collection IN ('saved-searches','tag-picks')`)
    .all(site);
  for (const row of duplicates) {
    const value = JSON.stringify(combine(JSON.parse(row.old), JSON.parse(row.incoming)));
    if (value !== row.old) {
      db.prepare("UPDATE records SET value=?,revision=? WHERE site=? AND collection=? AND key=?").run(
        value,
        ++revision,
        site,
        row.collection,
        row.key,
      );
    }
  }
}

function trim(db: Database.Database, site: string, collection: string, field: string, limit: number) {
  db.prepare(`WITH overflow AS MATERIALIZED (
      SELECT key,row_number() OVER (ORDER BY json_extract(value,?) DESC,revision DESC) AS n
      FROM records WHERE site=? AND collection=? AND value IS NOT NULL
    )
    UPDATE records SET value=NULL,progress_at=NULL,revision=?+overflow.n
    FROM overflow WHERE records.key=overflow.key AND site=? AND collection=? AND overflow.n>?`).run(
    "$." + field,
    site,
    collection,
    latest(db, site),
    site,
    collection,
    limit,
  );
}

function restoreRecords(db: Database.Database, site: string, replace: boolean) {
  if (replace) {
    // 未在归档中出现的键也要让已连接设备收到删除通知，保持原有游标单调递增。
    const prev = latest(db, site);
    db.prepare(`WITH old AS MATERIALIZED (
      SELECT rowid,row_number() OVER(ORDER BY revision) AS n FROM records WHERE site=?
    ) UPDATE records SET value=CASE collection
      WHEN 'saved-searches' THEN '{"groups":[]}'
      WHEN 'tag-picks' THEN json_object('clearedAt',?,'picks',json('[]'))
      ELSE NULL END,progress_at=NULL,revision=?+old.n,deleted_revision=?+old.n
      FROM old WHERE records.rowid=old.rowid`).run(site, Date.now(), prev, prev);
  } else {
    restoreLists(db, site);
  }
  const offset = latest(db, site);
  db.prepare(`INSERT OR ${replace ? "REPLACE" : "IGNORE"} INTO records
    (site,collection,key,value,progress_at,deleted_revision,revision)
    SELECT site,collection,key,value,progress_at,
      CASE WHEN deleted_revision>0 OR ? THEN ?+n ELSE 0 END,?+n
    FROM (SELECT *,row_number() OVER(ORDER BY revision) AS n FROM incoming.records WHERE site=?)
    WHERE ? OR (value IS NOT NULL AND key!='')`).run(Number(replace), offset, offset, site, Number(replace));
  if (!replace) {
    trim(db, site, "search", "searchedAt", 8);
    trim(db, site, "history", "visitedAt", 500);
    trim(db, site, "progress", "progressAt", 500);
  }
}

/**
 * 在同一事务提交业务数据、文件索引和已完成的目录切换标记。
 *
 * @param db 已连接临时库的数据库。
 * @param id 切换的任务标识。
 * @param replace 是否覆盖现有数据。
 * @return 操作结束时完成。
 */
export function applyBackup(db: Database.Database, id: string, replace: boolean) {
  db.transaction(() => {
    for (const site of siteHosts) {
      restoreRecords(db, site, replace);
    }
    if (replace) {
      db.exec("DELETE FROM receipts; DELETE FROM cache_covers; DELETE FROM cache_files");
    }
    db.exec(`
      INSERT OR IGNORE INTO receipts SELECT * FROM incoming.receipts;
      INSERT OR IGNORE INTO cache_files SELECT * FROM incoming.cache_files;
      INSERT OR IGNORE INTO cache_covers SELECT * FROM incoming.cache_covers;
      CREATE TABLE IF NOT EXISTS backup_state (singleton INTEGER PRIMARY KEY, id TEXT NOT NULL);
    `);
    db.prepare("INSERT OR REPLACE INTO backup_state VALUES(1,?)").run(id);
  }).immediate();
}
