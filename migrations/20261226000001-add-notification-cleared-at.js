'use strict'
/**
 * Notifications 新增 clearedAt：使用者清除已讀通知的時間（NULL 表示未清除）。
 * 不直接刪除，保留 dedupeKey，避免定時工作把清除過的通知再發一次；滿 90 天仍會由定時工作刪除。
 * @type {import('sequelize-cli').Migration}
 */
module.exports = {
  async up (queryInterface, Sequelize) {
    await queryInterface.addColumn('Notifications', 'clearedAt', { allowNull: true, type: Sequelize.DATE })
  },
  async down (queryInterface) {
    await queryInterface.removeColumn('Notifications', 'clearedAt')
  }
}
