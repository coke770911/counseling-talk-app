'use strict'
/**
 * AuditLogs：操作紀錄（只新增；修改只記欄位名稱、不存資料內容；保留 3 年）
 * 並把新權限 audit.view（查看操作紀錄）加給角色 1
 * @type {import('sequelize-cli').Migration}
 */
module.exports = {
  async up (queryInterface, Sequelize) {
    await queryInterface.createTable('AuditLogs', {
      id: { allowNull: false, autoIncrement: true, primaryKey: true, type: Sequelize.INTEGER },
      userId: { allowNull: true, type: Sequelize.INTEGER },
      account: { allowNull: true, type: Sequelize.STRING(50) },
      username: { allowNull: true, type: Sequelize.STRING(50) },
      action: { allowNull: false, type: Sequelize.STRING(20) },
      resource: { allowNull: false, type: Sequelize.STRING(30) },
      resourceId: { allowNull: true, type: Sequelize.STRING(50) },
      summary: { allowNull: true, type: Sequelize.STRING(500) },
      ip: { allowNull: true, type: Sequelize.STRING(45) },
      userAgent: { allowNull: true, type: Sequelize.STRING(200) },
      createdAt: { allowNull: false, type: Sequelize.DATE }
    })
    await queryInterface.addIndex('AuditLogs', ['createdAt'], { name: 'IX_AuditLogs_createdAt' })
    await queryInterface.addIndex('AuditLogs', ['account', 'createdAt'], { name: 'IX_AuditLogs_account' })
    await queryInterface.addIndex('AuditLogs', ['resource', 'resourceId'], { name: 'IX_AuditLogs_resource' })
    await queryInterface.sequelize.query(
      "UPDATE [UserAuths] SET [permissions] = [permissions] + ',audit.view' WHERE [id] = 1 AND ',' + [permissions] + ',' NOT LIKE '%,audit.view,%'")
  },

  async down (queryInterface) {
    await queryInterface.sequelize.query(
      "UPDATE [UserAuths] SET [permissions] = REPLACE([permissions], ',audit.view', '') WHERE [id] = 1")
    await queryInterface.dropTable('AuditLogs')
  }
}
