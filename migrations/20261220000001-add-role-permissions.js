'use strict'
/**
 * 角色管理：UserAuths 加上說明、資料範圍與權限欄位。
 * 既有四個角色依原本寫死在程式的行為設定，上線後每個人的權限都不變：
 * - 1：全部個案，具備所有權限
 * - 2：自己擔任個管員的個案；新增／修改個案、結案、管理所有行事曆事件
 * - 3、4：指派給自己且未結案的個案；結案
 * @type {import('sequelize-cli').Migration}
 */
const ALL = 'case.create,case.edit,case.delete,case.close,talk.manageAll,event.manageAll,report.full,room.manage,user.manage'

/** @type {Array<[number, string, string]>} */
const SEED = [
  [1, 'all', ALL],
  [2, 'managed', 'case.create,case.edit,case.close,event.manageAll'],
  [3, 'assigned', 'case.close'],
  [4, 'assigned', 'case.close']
]

module.exports = {
  async up (queryInterface, Sequelize) {
    await queryInterface.addColumn('UserAuths', 'description', { type: Sequelize.STRING(200), allowNull: true })
    await queryInterface.addColumn('UserAuths', 'dataScope', { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'assigned' })
    await queryInterface.addColumn('UserAuths', 'permissions', { type: Sequelize.STRING(1000), allowNull: false, defaultValue: '' })
    for (const [id, scope, perms] of SEED) {
      await queryInterface.bulkUpdate('UserAuths', { dataScope: scope, permissions: perms }, { id })
    }
  },

  async down (queryInterface) {
    await queryInterface.removeColumn('UserAuths', 'permissions')
    await queryInterface.removeColumn('UserAuths', 'dataScope')
    await queryInterface.removeColumn('UserAuths', 'description')
  }
}
