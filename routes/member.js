// @ts-check
'use strict'

/**
 * 個案基本資料頁面（資料由 /api/v1/members 提供）
 */

const express = require('express')
const db = require('../models')
const { getPrincipal } = require('../lib/auth/middleware')
const { notFound } = require('../lib/errors')
const { parse, z } = require('../lib/validate')
const { serializeMember } = require('./api/v1/members')

const router = express.Router()

// 基本資料建檔介面（id = new 表示新增）
router.get('/view/:id', async (req, res) => {
  const p = getPrincipal(res)
  const id = parse(z.union([z.literal('new'), z.coerce.number().int().positive()]), req.params.id)

  if (id === 'new') {
    const memberData = {
      uid: '', cardId: '', name: '', birthday: '', age: '', sex: '', marry: false,
      dept: '', grade: '', class: '', mobile: '', tel: '', email: '', isContact: true,
      address: '', regaddress: '', contactName: '', contactRelation: '', contactTel: '', contactPhone: '',
      creatorName: p.username,
      editorName: p.username,
      updatedLocal: new Date().toLocaleString()
    }
    res.render('member/member_view', { title: '基本資料建檔', memberData })
    return
  }

  const member = await db.Member.findOne({
    include: [
      { association: 'refCreator', attributes: ['username'] },
      { association: 'refEditor', attributes: ['username'] }
    ],
    where: { id }
  })
  if (member === null) throw notFound()
  const json = serializeMember(member)
  const creator = /** @type {{ username?: string } | null | undefined} */ (json.refCreator)
  const editor = /** @type {{ username?: string } | null | undefined} */ (json.refEditor)
  const memberData = {
    ...json,
    birthday: json.birthday ?? '',
    age: json.age ?? '',
    creatorName: creator?.username ?? '',
    editorName: editor?.username ?? ''
  }
  res.render('member/member_view', { title: '基本資料建檔', memberData })
})

// 個案資料列表介面
router.get('/listview', (req, res) => {
  res.render('member/member_list', { title: '基本資料建檔' })
})

module.exports = router
