'use strict'
/**
 * RefreshTokens：存放 refresh token 的 SHA-256 雜湊（不存明碼），支援輪替與撤銷。
 * @type {import('sequelize-cli').Migration}
 */
module.exports = {
  async up (queryInterface, Sequelize) {
    await queryInterface.createTable('RefreshTokens', {
      id: { allowNull: false, autoIncrement: true, primaryKey: true, type: Sequelize.INTEGER },
      userId: { allowNull: false, type: Sequelize.INTEGER },
      tokenHash: { allowNull: false, type: Sequelize.STRING(64) },
      familyId: { allowNull: false, type: Sequelize.STRING(36) },
      expiresAt: { allowNull: false, type: Sequelize.DATE },
      rotatedAt: { allowNull: true, type: Sequelize.DATE },
      revokedAt: { allowNull: true, type: Sequelize.DATE },
      userAgent: { allowNull: true, type: Sequelize.STRING(255) },
      createdAt: { allowNull: false, type: Sequelize.DATE },
      updatedAt: { allowNull: false, type: Sequelize.DATE }
    })
    await queryInterface.addIndex('RefreshTokens', ['tokenHash'], { unique: true, name: 'UX_RefreshTokens_tokenHash' })
    await queryInterface.addIndex('RefreshTokens', ['familyId'], { name: 'IX_RefreshTokens_familyId' })
    await queryInterface.addIndex('RefreshTokens', ['userId'], { name: 'IX_RefreshTokens_userId' })
  },
  async down (queryInterface) {
    await queryInterface.dropTable('RefreshTokens')
  }
}
