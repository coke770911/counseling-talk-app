'use strict'
/**
 * 加上唯一索引，從資料庫層防止重複建立（不能只靠前端或 findOrCreate）。
 * 僅計入未刪除（deletedAt IS NULL）的資料，SQL Server 使用篩選索引（filtered index）。
 *
 * ⚠ 執行前請先確認既有資料沒有重複，否則建立索引會失敗。檢查 SQL：
 *   SELECT caseId, keyinUser, keyinDate, COUNT(*) FROM TalkRecords WHERE deletedAt IS NULL GROUP BY caseId, keyinUser, keyinDate HAVING COUNT(*) > 1;
 *   SELECT caseId, COUNT(*) FROM CloseRecords WHERE deletedAt IS NULL GROUP BY caseId HAVING COUNT(*) > 1;
 *   SELECT memberUid, memberSource, COUNT(*) FROM CaseRecords WHERE deletedAt IS NULL AND isClose = 0 GROUP BY memberUid, memberSource HAVING COUNT(*) > 1;
 *   SELECT uid, COUNT(*) FROM Members WHERE deletedAt IS NULL GROUP BY uid HAVING COUNT(*) > 1;
 *   SELECT account, COUNT(*) FROM UserData WHERE deletedAt IS NULL GROUP BY account HAVING COUNT(*) > 1;
 *   SELECT title, COUNT(*) FROM Rooms WHERE deletedAt IS NULL GROUP BY title HAVING COUNT(*) > 1;
 * @type {import('sequelize-cli').Migration}
 */
const INDEXES = [
  { table: 'TalkRecords', name: 'UX_TalkRecords_case_user_date', columns: ['caseId', 'keyinUser', 'keyinDate'], where: 'deletedAt IS NULL' },
  { table: 'CloseRecords', name: 'UX_CloseRecords_case', columns: ['caseId'], where: 'deletedAt IS NULL' },
  { table: 'CaseRecords', name: 'UX_CaseRecords_open_member_source', columns: ['memberUid', 'memberSource'], where: 'deletedAt IS NULL AND isClose = 0' },
  { table: 'Members', name: 'UX_Members_uid', columns: ['uid'], where: 'deletedAt IS NULL' },
  { table: 'UserData', name: 'UX_UserData_account', columns: ['account'], where: 'deletedAt IS NULL' },
  { table: 'Rooms', name: 'UX_Rooms_title', columns: ['title'], where: 'deletedAt IS NULL' }
]

module.exports = {
  async up (queryInterface) {
    for (const ix of INDEXES) {
      const cols = ix.columns.map(c => `[${c}]`).join(', ')
      await queryInterface.sequelize.query(`CREATE UNIQUE INDEX [${ix.name}] ON [${ix.table}] (${cols}) WHERE ${ix.where};`)
    }
  },
  async down (queryInterface) {
    for (const ix of INDEXES) {
      await queryInterface.sequelize.query(`DROP INDEX [${ix.name}] ON [${ix.table}];`)
    }
  }
}
