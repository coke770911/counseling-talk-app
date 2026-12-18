'use strict'
/**
 * Notifications：站內通知（收件者、種類、標題、內容、站內連結、已讀時間）
 * dedupeKey 以篩選式唯一索引防止同一事件重複通知（例如晤談紀錄待填）
 * @type {import('sequelize-cli').Migration}
 */
module.exports = {
  async up (queryInterface, Sequelize) {
    await queryInterface.createTable('Notifications', {
      id: { allowNull: false, autoIncrement: true, primaryKey: true, type: Sequelize.INTEGER },
      userId: { allowNull: false, type: Sequelize.INTEGER },
      type: { allowNull: false, type: Sequelize.STRING(30) },
      title: { allowNull: false, type: Sequelize.STRING(200) },
      body: { allowNull: true, type: Sequelize.STRING(500) },
      link: { allowNull: true, type: Sequelize.STRING(200) },
      dedupeKey: { allowNull: true, type: Sequelize.STRING(120) },
      readAt: { allowNull: true, type: Sequelize.DATE },
      createdAt: { allowNull: false, type: Sequelize.DATE },
      updatedAt: { allowNull: false, type: Sequelize.DATE }
    })
    await queryInterface.addIndex('Notifications', ['userId', 'readAt'], { name: 'IX_Notifications_user_read' })
    await queryInterface.addIndex('Notifications', ['createdAt'], { name: 'IX_Notifications_createdAt' })
    await queryInterface.sequelize.query(
      'CREATE UNIQUE NONCLUSTERED INDEX [UX_Notifications_user_dedupe] ON [Notifications] ([userId], [dedupeKey]) WHERE [dedupeKey] IS NOT NULL'
    )
  },
  async down (queryInterface) {
    await queryInterface.dropTable('Notifications')
  }
}
