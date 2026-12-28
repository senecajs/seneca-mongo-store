/* Copyright (c) 2010-2020 Richard Rodger and other contributors, MIT License */
'use strict'

const { callbackify } = require('node:util')

const { MongoClient } = require('mongodb')

const { intern } = require('./lib/intern')

const name = 'mongo-store'

/*
native$ = object => use object as query, no meta settings
native$ = array => use first elem as query, second elem as meta settings
*/

const mongo_store = function mongo_store(options) {
  const seneca = this
  let desc

  let dbinst = null
  let dbclient = null

  // The driver returns promises. The entity store actions use callbacks.
  function action(work) {
    const run = callbackify(work)

    return function (msg, done) {
      run(msg, function (err, out) {
        if (err) {
          seneca.log.error('entity', err, msg, { store: name })
          return done(err)
        }

        return done(null, out)
      })
    }
  }

  async function configure(conf) {
    // defer connection
    // TODO: expose connection action
    //if (!_.isUndefined(conf.connect) && !conf.connect) {
    if (false === conf.connect) {
      return
    }

    // Turn the hash into a mongo uri
    if (!conf.uri) {
      conf.uri = 'mongodb://'
      conf.uri += conf.username ? conf.username : ''
      conf.uri += conf.password ? ':' + conf.password + '@' : ''
      conf.uri += conf.host || conf.server
      conf.uri += conf.port ? ':' + conf.port : ':27017'
    }

    conf.db = conf.db || conf.name

    // Connect using the URI
    dbclient = await MongoClient.connect(conf.uri)

    // Set the instance to use throughout the plugin
    dbinst = dbclient.db(conf.db)
    seneca.log.debug('init', 'db open', conf.db)
  }

  function getcoll(ent) {
    const canon = ent.canon$({ object: true })
    return dbinst.collection((canon.base ? canon.base + '_' : '') + canon.name)
  }

  function getquery(q) {
    return [intern.fixquery(q, seneca, options), intern.metaquery(q)]
  }

  function docent(qent, doc) {
    doc.id = intern.idstr(doc._id)
    delete doc._id
    return qent.make$(doc)
  }

  const store = {
    name: name,

    close: action(async function () {
      if (dbclient) {
        await dbclient.close()
      }
    }),

    save: action(async function (msg) {
      const { ent } = msg
      const coll = getcoll(ent)
      const upsert_fields = null == ent.id ? isUpsert(msg) : null

      let operation_name, doc

      if (null != ent.id) {
        operation_name = 'save/update'
        doc = await update(ent, coll)
      } else if (null != upsert_fields) {
        operation_name = 'save/upsert'
        doc = await upsert(upsert_fields, ent, coll)
      } else {
        operation_name = 'save/insert'
        doc = await insert(ent, coll)
      }

      const fent = intern.makeent(doc, ent, seneca)
      seneca.log.debug(operation_name, ent, desc)
      return fent

      function isUpsert(msg) {
        if (!Array.isArray(msg.q.upsert$)) {
          return null
        }

        const upsert_fields = msg.q.upsert$.filter((p) => !p.includes('$'))
        const public_entdata = msg.ent.data$(false)

        const is_upsert =
          upsert_fields.length > 0 &&
          upsert_fields.every((p) => p in public_entdata)

        return is_upsert ? upsert_fields : null
      }

      function upsert(upsert_fields, ent, coll) {
        const filter_by = upsert_fields.reduce((acc, field) => {
          acc[field] = ent[field]
          return acc
        }, {})

        const replacement = { $set: ent.data$(false) }
        const new_id = intern.ensure_id(ent, options)

        if (null != new_id) {
          replacement.$setOnInsert = { _id: new_id }
        }

        return intern.attempt_upsert(coll, filter_by, replacement)
      }

      async function insert(ent, coll) {
        const id = intern.ensure_id(ent, options)
        const new_doc = Object.assign({}, ent.data$(false))

        if (null != id) {
          new_doc._id = id
        }

        const { insertedId } = await coll.insertOne(new_doc)
        new_doc._id = insertedId
        return new_doc
      }

      function update(ent, coll) {
        const entp = ent.data$(false)
        const q = { _id: intern.makeid(ent.id) }
        delete entp.id

        // Reply with the document as it is after the save.
        const opts = { upsert: true, returnDocument: 'after' }

        return intern.should_merge(ent, options)
          ? coll.findOneAndUpdate(q, { $set: entp }, opts)
          : coll.findOneAndReplace(q, entp, opts)
      }
    }),

    load: action(async function ({ qent, q }) {
      const doc = await getcoll(qent).findOne(...getquery(q))
      const fent = doc ? docent(qent, doc) : null
      seneca.log.debug('load', q, fent, desc)
      return fent
    }),

    list: action(async function ({ qent, q }) {
      const docs = await getcoll(qent)
        .find(...getquery(q))
        .toArray()
      const list = docs.map((doc) => docent(qent, doc))
      seneca.log.debug('list', q, list.length, list[0], desc)
      return list
    }),

    remove: action(async function ({ qent, q }) {
      const coll = getcoll(qent)

      // default false
      if (q.all$) {
        const docs = await coll.find(...getquery(q)).toArray()
        await coll.deleteMany({ _id: { $in: docs.map((doc) => doc._id) } })
        seneca.log.debug('remove/all', q, desc)
        return null
      }

      const doc = await coll.findOne(...getquery(q))

      if (doc) {
        await coll.deleteOne({ _id: doc._id })
        seneca.log.debug('remove/one', q, doc, desc)
      }

      // default false
      return doc && q.load$ ? doc : null
    }),

    native: action(async function () {
      // Fails if the database cannot be used.
      await dbinst.collection('seneca').findOne({})
      return dbinst
    }),
  }

  // @seneca/entity exports the store init function as entity/init.
  const store_init = seneca.export('entity/init')
  if ('function' !== typeof store_init) {
    throw new Error(
      'mongo-store: load @seneca/entity before this plugin, for example ' +
        "seneca.use('@seneca/entity').use('@seneca/mongo-store')"
    )
  }
  const meta = store_init(seneca, options, store)
  desc = meta.desc

  seneca.add({ init: store.name, tag: meta.tag }, function (args, done) {
    configure(options).then(() => done(), done)
  })

  return {
    name: store.name,
    tag: meta.tag,
    export: {
      mongo: () => dbinst,
    },
  }
}

mongo_store.intern = intern

module.exports = mongo_store
