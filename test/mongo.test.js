/*
  MIT License,
  Copyright (c) 2010-2021, Richard Rodger and other contributors.
*/

'use strict'

const Assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const NodeTest = require('node:test')

const Seneca = require('seneca')

const MONGO_HOST = process.env.SENECA_TEST_MONGO_HOST || '127.0.0.1'
const MONGO_PORT = parseInt(process.env.SENECA_TEST_MONGO_PORT || '27117', 10)
const Async = require('async')

const Shared = require('@seneca/store-test')

const { describe, before, beforeEach, after, afterEach } = NodeTest

const { make_it } = require('./support/helpers')
const it = make_it(NodeTest)

// Every Seneca instance opened by this file is closed after all tests,
// so the MongoDB client connections are released and the process exits.
const opened = []

function track(seneca) {
  opened.push(seneca)
  return seneca
}

after(async function () {
  for (const seneca of opened) {
    await new Promise((resolve) => seneca.close(resolve))
  }
})

// The test at the top level comes first, as lab ran the tests of a script
// before its describe blocks.
it('extra test', function (done) {
  const si = makeSenecaForTest()
  extratest(si, done)
})

describe('shared tests', function () {
  const si = makeSenecaForTest()

  const si_merge = makeSenecaForTest({
    mongo_store_opts: {
      merge: false,
    },
  })

  before(() => prepareForRaceConditionTesting(si))

  after(() => unprepareAfterRaceConditionTesting(si))

  Shared.basictest({
    seneca: si,
    senecaMerge: si_merge,
    script: NodeTest,
  })

  Shared.limitstest({
    seneca: si,
    script: NodeTest,
  })

  Shared.sorttest({
    seneca: si,
    script: NodeTest,
  })

  Shared.upserttest({
    seneca: si,
    script: NodeTest,
  })

  // NOTE: WARNING: The reason we need a unique index on the users.email
  // field is for Mongo to be able to avert race conditions. Without it,
  // the plugin will fail the race condition tests.
  //
  // It is a case of a leaky abstraction that we "know" what collection
  // and what field will be used in a race condition test in @seneca/store-test.
  // We may want to come up with a better alternative in the future.
  //
  function prepareForRaceConditionTesting(si) {
    return new Promise((resolve, reject) => {
      return si.make('users').native$((err, db) => {
        if (err) {
          return reject(err)
        }

        return db
          .collection('users')
          .createIndex({ email: 1 }, { unique: true })
          .then(resolve, reject)
      })
    })
  }

  function unprepareAfterRaceConditionTesting(si) {
    return new Promise((resolve, reject) => {
      return si.make('users').native$((err, db) => {
        if (err) {
          return reject(err)
        }

        return db
          .collection('users')
          .dropIndex({ email: 1 })
          .then(resolve, reject)
      })
    })
  }
})

describe('#list$, when mongo_operator_shortcut:false', () => {
  const si = makeSenecaForTest({
    mongo_store_opts: {
      mongo_operator_shortcut: false,
    },
  })

  before(() => clearDb(si))

  after(() => clearDb(si))

  before(
    () =>
      new Promise((resolve, reject) => {
        si.make('products')
          .data$({ name: 'cherry', price: 95 })
          .save$((err, product) => {
            if (err) {
              return reject(err)
            }

            return resolve(product)
          })
      })
  )

  before(
    () =>
      new Promise((resolve, reject) => {
        si.make('products')
          .data$({ name: 'orange', price: 200 })
          .save$((err, product) => {
            if (err) {
              return reject(err)
            }

            return resolve(product)
          })
      })
  )

  it('removes mongo props from the query', (fin) => {
    si.test(fin)

    si.make('products').list$(
      {
        $or: [{ name: 'cherry' }, { price: 200 }],
      },
      (err, products) => {
        if (err) {
          return fin(err)
        }

        Assert.equal(products.length, 2)

        return fin()
      }
    )
  })
})

describe('#list$, when mongo_operator_shortcut:true', () => {
  const si = makeSenecaForTest({
    mongo_store_opts: {
      mongo_operator_shortcut: true,
    },
  })

  before(() => clearDb(si))

  after(() => clearDb(si))

  before(
    () =>
      new Promise((resolve, reject) => {
        si.make('products')
          .data$({ name: 'blackberry', price: 95 })
          .save$((err, product) => {
            if (err) {
              return reject(err)
            }

            return resolve(product)
          })
      })
  )

  before(
    () =>
      new Promise((resolve, reject) => {
        si.make('products')
          .data$({ name: 'orange', price: 200 })
          .save$((err, product) => {
            if (err) {
              return reject(err)
            }

            return resolve(product)
          })
      })
  )

  it('keeps mongo props in the query', (fin) => {
    si.test(fin)

    si.make('products').list$(
      {
        $or: [{ name: 'cherry' }, { price: 200 }],
      },
      (err, products) => {
        if (err) {
          return fin(err)
        }

        Assert.equal(products.length, 1)
        Assert.equal(products[0].name, 'orange')

        return fin()
      }
    )
  })
})

describe('#list$, mongo_operator_shortcut:true, mixed query', () => {
  const si = makeSenecaForTest({
    mongo_store_opts: {
      mongo_operator_shortcut: true,
    },
  })

  before(() => clearDb(si))

  after(() => clearDb(si))

  before(
    () =>
      new Promise((resolve, reject) => {
        si.make('products')
          .data$({ name: 'cherry', price: 95, version: 1 })
          .save$((err, product) => {
            if (err) {
              return reject(err)
            }

            return resolve(product)
          })
      })
  )

  before(
    () =>
      new Promise((resolve, reject) => {
        si.make('products')
          .data$({ name: 'orange', price: 200, version: 2 })
          .save$((err, product) => {
            if (err) {
              return reject(err)
            }

            return resolve(product)
          })
      })
  )

  it('does not break array-args', (fin) => {
    si.test(fin)

    si.make('products').list$(
      {
        version: [1, 2],
        $or: [{ name: 'cherry' }, { price: 200 }],
      },
      (err, products) => {
        if (err) {
          return fin(err)
        }

        Assert.equal(products.length, 2)

        return fin()
      }
    )
  })
})

describe('#list$, when the mongo_operator_shortcut option is missing', () => {
  const si = makeSenecaForTest()

  before(() => clearDb(si))

  after(() => clearDb(si))

  before(
    () =>
      new Promise((resolve, reject) => {
        si.make('products')
          .data$({ name: 'blackberry', price: 95 })
          .save$((err, product) => {
            if (err) {
              return reject(err)
            }

            return resolve(product)
          })
      })
  )

  before(
    () =>
      new Promise((resolve, reject) => {
        si.make('products')
          .data$({ name: 'orange', price: 200 })
          .save$((err, product) => {
            if (err) {
              return reject(err)
            }

            return resolve(product)
          })
      })
  )

  it('keeps mongo props in the query', (fin) => {
    si.test(fin)

    si.make('products').list$(
      {
        $or: [{ name: 'cherry' }, { price: 200 }],
      },
      (err, products) => {
        if (err) {
          return fin(err)
        }

        Assert.equal(products.length, 1)
        Assert.equal(products[0].name, 'orange')

        return fin()
      }
    )
  })
})

describe('the save$ query includes the id$ field', () => {
  const si = makeSenecaForTest()

  beforeEach(() => clearDb(si))

  afterEach(() => clearDb(si))

  const new_id = 'ffffa6f73a861890cc1f4e23'

  it('creates a new entity with the given id', (fin) => {
    si.test(fin)

    si.make('users')
      .data$({ first_name: 'Frank', last_name: 'Sinatra' })
      .save$({ id$: new_id }, (err) => {
        if (err) {
          return fin(err)
        }

        si.make('users').list$({}, (err, users) => {
          if (err) {
            return fin(err)
          }

          Assert.equal(users.length, 1)

          const user = users[0]

          Assert.equal(user.id, new_id)

          return fin()
        })
      })
  })

  it('passes the new entity to the save$ callback', (fin) => {
    si.test(fin)

    si.make('users')
      .data$({ first_name: 'Frank', last_name: 'Sinatra' })
      .save$({ id$: new_id }, (err, user) => {
        if (err) {
          return fin(err)
        }

        Assert.partialDeepStrictEqual(user, {
          id: new_id,
          first_name: 'Frank',
          last_name: 'Sinatra',
        })

        return fin()
      })
  })
})

describe('the mongo store plugin is passed the `generate_id` option', () => {
  const new_id = 'ffffa6f73a861890cc1f4e23'

  const si = makeSenecaForTest({
    mongo_store_opts: {
      generate_id(_ent) {
        return new_id
      },
    },
  })

  beforeEach(() => clearDb(si))

  afterEach(() => clearDb(si))

  it('creates a new entity with the given id', (fin) => {
    si.test(fin)

    si.make('users')
      .data$({ first_name: 'Frank', last_name: 'Sinatra' })
      .save$((err) => {
        if (err) {
          return fin(err)
        }

        si.make('users').list$({}, (err, users) => {
          if (err) {
            return fin(err)
          }

          Assert.equal(users.length, 1)

          const user = users[0]

          Assert.equal(user.id, new_id)

          return fin()
        })
      })
  })

  it('passes the new entity to the save$ callback', (fin) => {
    si.test(fin)

    si.make('users')
      .data$({ first_name: 'Frank', last_name: 'Sinatra' })
      .save$((err, user) => {
        if (err) {
          return fin(err)
        }

        Assert.partialDeepStrictEqual(user, {
          id: new_id,
          first_name: 'Frank',
          last_name: 'Sinatra',
        })

        return fin()
      })
  })
})

describe('both the save$.id$ field is present and the plugin includes the `generate_id` option', () => {
  const new_id_via_generate_id = 'ffffa6f73a861890cc1f4e23'
  const new_id_via_save_query = 'bbbba6f73a861890cc1f4e23'

  const si = makeSenecaForTest({
    mongo_store_opts: {
      generate_id(_ent) {
        return new_id_via_generate_id
      },
    },
  })

  before(() => waitOnSeneca(si))

  beforeEach(() => clearDb(si))

  afterEach(() => clearDb(si))

  it('creates a new entity with the id in the save$ query', (fin) => {
    si.test(fin)

    si.make('users')
      .data$({ first_name: 'Frank', last_name: 'Sinatra' })
      .save$({ id$: new_id_via_save_query }, (err) => {
        if (err) {
          return fin(err)
        }

        si.make('users').list$({}, (err, users) => {
          if (err) {
            return fin(err)
          }

          Assert.equal(users.length, 1)

          const user = users[0]

          Assert.equal(user.id, new_id_via_save_query)

          return fin()
        })
      })
  })

  it('passes the new entity to the save$ callback', (fin) => {
    si.test(fin)

    si.make('users')
      .data$({ first_name: 'Frank', last_name: 'Sinatra' })
      .save$({ id$: new_id_via_save_query }, (err, user) => {
        if (err) {
          return fin(err)
        }

        Assert.partialDeepStrictEqual(user, {
          id: new_id_via_save_query,
          first_name: 'Frank',
          last_name: 'Sinatra',
        })

        return fin()
      })
  })
})

describe('#save$, when the merge:false option is passed to the plugin', () => {
  const si_merge = makeSenecaForTest({
    mongo_store_opts: {
      merge: false,
    },
  })

  before(() => clearDb(si_merge))

  after(() => clearDb(si_merge))

  before(
    () =>
      new Promise((resolve, reject) => {
        si_merge
          .make('users')
          .data$({ first_name: 'Frank', last_name: 'Sinatra' })
          .save$((err) => {
            if (err) {
              return reject(err)
            }

            return resolve()
          })
      })
  )

  let target_user_id

  before(
    () =>
      new Promise((resolve, reject) => {
        si_merge
          .make('users')
          .data$({ first_name: 'Elvis', last_name: 'Presley' })
          .save$((err, user) => {
            if (err) {
              return reject(err)
            }

            target_user_id = user.id

            return resolve()
          })
      })
  )

  let target_user

  before(
    () =>
      new Promise((resolve, reject) => {
        // Do a fresh fetch from the db.
        //
        si_merge.make('users').load$(target_user_id, (err, user) => {
          if (err) {
            return reject(err)
          }

          Assert.ok(user, 'users')
          target_user = user

          return resolve()
        })
      })
  )

  it('replaces the existing entity', (fin) => {
    si_merge.test(fin)

    target_user.data$({ first_name: 'ELVIS' }).save$((err) => {
      if (err) {
        return fin(err)
      }

      return si_merge.make('users').list$((err, users) => {
        if (err) {
          return fin(err)
        }

        Assert.equal(users.length, 2)

        Assert.partialDeepStrictEqual(users[0], {
          first_name: 'Frank',
          last_name: 'Sinatra',
        })

        Assert.partialDeepStrictEqual(users[1], {
          id: target_user_id,
          first_name: 'ELVIS',
          last_name: 'Presley',
        })

        return fin()
      })
    })
  })
})

describe('#save$, when without the merge option', () => {
  const si = makeSenecaForTest()

  before(() => clearDb(si))

  after(() => clearDb(si))

  before(
    () =>
      new Promise((resolve, reject) => {
        si.make('users')
          .data$({ first_name: 'Frank', last_name: 'Sinatra' })
          .save$((err) => {
            if (err) {
              return reject(err)
            }

            return resolve()
          })
      })
  )

  let target_user_id

  before(
    () =>
      new Promise((resolve, reject) => {
        si.make('users')
          .data$({ first_name: 'Elvis', last_name: 'Presley' })
          .save$((err, user) => {
            if (err) {
              return reject(err)
            }

            target_user_id = user.id

            return resolve()
          })
      })
  )

  let target_user

  before(
    () =>
      new Promise((resolve, reject) => {
        // Do a fresh fetch from the db.
        //
        si.make('users').load$(target_user_id, (err, user) => {
          if (err) {
            return reject(err)
          }

          Assert.ok(user, 'users')

          target_user = user

          return resolve()
        })
      })
  )

  it('updates the existing entity', (fin) => {
    si.test(fin)

    target_user.data$({ first_name: 'ELVIS' }).save$((err) => {
      if (err) {
        return fin(err)
      }

      si.make('users').list$({}, (err, users) => {
        if (err) {
          return fin(err)
        }

        Assert.equal(users.length, 2)

        Assert.partialDeepStrictEqual(users[0], {
          first_name: 'Frank',
          last_name: 'Sinatra',
        })

        Assert.partialDeepStrictEqual(users[1], {
          id: target_user_id,
          first_name: 'ELVIS',
          last_name: 'Presley',
        })

        return fin()
      })
    })
  })
})

describe('upsert, generate_id option, matching entity exists', () => {
  const new_id = 'bbbba6f73a861890cc1f4e23'

  const si = makeSenecaForTest({
    mongo_store_opts: {
      generate_id(ent) {
        if ('age' in ent) {
          return new_id
        }

        return null
      },
    },
  })

  before(() => waitOnSeneca(si))

  before(() => clearDb(si))

  after(() => clearDb(si))

  let target_user_id

  before(
    () =>
      new Promise((resolve, reject) => {
        si.make('users')
          .data$({ first_name: 'Elvis', last_name: 'Presley' })
          .save$((err, user) => {
            if (err) {
              return reject(err)
            }

            target_user_id = user.id

            return resolve()
          })
      })
  )

  let target_user

  before(
    () =>
      new Promise((resolve, reject) => {
        // Do a fresh fetch from the db.
        //
        si.make('users').load$(target_user_id, (err, user) => {
          if (err) {
            return reject(err)
          }

          Assert.ok(user, 'users')
          target_user = user

          return resolve()
        })
      })
  )

  it('updates the fields and ignores the generate_id option', (fin) => {
    si.test(fin)

    si.make('users')
      .data$({ first_name: 'Elvis', last_name: 'PRESLEY', age: 25 })
      .save$({ upsert$: ['first_name'] }, (err) => {
        if (err) {
          return fin(err)
        }

        si.make('users').list$({}, (err, users) => {
          if (err) {
            return fin(err)
          }

          Assert.equal(users.length, 1)

          Assert.partialDeepStrictEqual(users[0], {
            first_name: 'Elvis',
            last_name: 'PRESLEY',
            age: 25,
          })

          Assert.notEqual(users[0].id, new_id)

          return fin()
        })
      })
  })
})

describe("upsert, generate_id option, matching entity doesn't exist", () => {
  const new_id = 'ffffa6f73a861890cc1f4e23'

  const si = makeSenecaForTest({
    mongo_store_opts: {
      generate_id(_ent) {
        return new_id
      },
    },
  })

  before(() => waitOnSeneca(si))

  before(() => clearDb(si))

  after(() => clearDb(si))

  it('creates a new entity with the given id', (fin) => {
    si.test(fin)

    si.make('users')
      .data$({ first_name: 'Frank', last_name: 'Sinatra' })
      .save$({ upsert$: ['first_name'] }, (err) => {
        if (err) {
          return fin(err)
        }

        si.make('users').list$({}, (err, users) => {
          if (err) {
            return fin(err)
          }

          Assert.equal(users.length, 1)

          const user = users[0]

          Assert.equal(user.id, new_id)

          return fin()
        })
      })
  })
})

describe('upsert, matches many entities on 1 upsert$ field', () => {
  const si = makeSenecaForTest()

  before(() => clearDb(si))

  after(() => clearDb(si))

  before(
    () =>
      new Promise((fin) => {
        si.make('products')
          .data$({ label: 'a toothbrush', price: '3.95' })
          .save$(fin)
      })
  )

  before(
    () =>
      new Promise((fin) => {
        si.make('products')
          .data$({ label: 'a toothbrush', price: '3.70' })
          .save$(fin)
      })
  )

  before(
    () =>
      new Promise((fin) => {
        si.make('products')
          .data$({ label: 'bbs tires', price: '4.10' })
          .save$(fin)
      })
  )

  it('updates a single matching entity', (fin) => {
    si.test(fin)

    si.make('products')
      .data$({ label: 'a toothbrush', price: '4.95' })
      .save$({ upsert$: ['label'] }, (err) => {
        if (err) {
          return fin(err)
        }

        si.make('products').list$({}, (err, products) => {
          if (err) {
            return fin(err)
          }

          Assert.equal(products.length, 3)

          Assert.partialDeepStrictEqual(products[0], {
            label: 'a toothbrush',
            price: '4.95',
          })

          Assert.partialDeepStrictEqual(products[1], {
            label: 'a toothbrush',
            price: '3.70',
          })

          Assert.partialDeepStrictEqual(products[2], {
            label: 'bbs tires',
            price: '4.10',
          })

          return fin()
        })
      })
  })
})

describe('upsert, matches many entities on 2 upsert$ fields', () => {
  const si = makeSenecaForTest()

  before(() => clearDb(si))

  after(() => clearDb(si))

  before(
    () =>
      new Promise((fin) => {
        si.make('products')
          .data$({
            label: 'a toothbrush',
            price: '3.95',
            coolness_factor: 2,
          })
          .save$(fin)
      })
  )

  before(
    () =>
      new Promise((fin) => {
        si.make('products')
          .data$({
            label: 'a toothbrush',
            price: '3.70',
            coolness_factor: 3,
          })
          .save$(fin)
      })
  )

  before(
    () =>
      new Promise((fin) => {
        si.make('products')
          .data$({
            label: 'bbs tires',
            price: '4.10',
            coolness_factor: 7,
          })
          .save$(fin)
      })
  )

  it('updates a single matching entity', (fin) => {
    si.test(fin)

    si.make('products')
      .data$({
        label: 'a toothbrush',
        price: '3.95',
        coolness_factor: 4,
      })
      .save$({ upsert$: ['label', 'price'] }, (err) => {
        if (err) {
          return fin(err)
        }

        si.make('products').list$({}, (err, products) => {
          if (err) {
            return fin(err)
          }

          Assert.equal(products.length, 3)

          Assert.partialDeepStrictEqual(products[0], {
            label: 'a toothbrush',
            price: '3.95',
            coolness_factor: 4,
          })

          Assert.partialDeepStrictEqual(products[1], {
            label: 'a toothbrush',
            price: '3.70',
            coolness_factor: 3,
          })

          Assert.partialDeepStrictEqual(products[2], {
            label: 'bbs tires',
            price: '4.10',
            coolness_factor: 7,
          })

          return fin()
        })
      })
  })
})

async function clearDb(seneca) {
  await clearCollection('products')
  await clearCollection('users')

  function clearCollection(coll_name) {
    return new Promise((resolve, reject) => {
      seneca.make(coll_name).remove$({ all$: true }, (err) => {
        if (err) {
          return reject(err)
        }

        return resolve()
      })
    })
  }
}

function waitOnSeneca(seneca) {
  return new Promise((fin) => {
    return seneca.ready(fin)
  })
}

// describe('mongo tests', function () {

//   // TODO: not in shared any more, id this needed?
//   // it('close test', function (done) {
//   //   Shared.closetest(si, testcount, done)
//   // })
// })

function extratest(si, done) {
  Async.series(
    {
      native: function (cb) {
        const foo = si.make$('foo')
        foo.native$(function (err, db) {
          if (err) return cb(err)

          db.collection('foo')
            .find({}, {})
            .toArray()
            .then((list) => {
              Assert.ok(Array.isArray(list))
              cb()
            })
            .catch(cb)
        })
      },

      native_query: function (cb) {
        const nat = si.make$('nat')
        nat.remove$({ all$: true }, function (err) {
          if (err) return cb(err)

          nat.a = 1
          nat.save$(function (err, nat) {
            if (err) return cb(err)

            nat = nat.make$()
            nat.a = 2
            nat.save$(function (err, nat) {
              if (err) return cb(err)

              nat.list$(
                {
                  native$: [
                    {
                      /* $or:[{a:1},{a:2}]*/
                    },
                    { sort: [['a', -1]] },
                  ],
                },
                function (err, list) {
                  if (err) return cb(err)
                  Assert.equal(2, list.length)
                  Assert.equal(2, list[0].a)
                  Assert.equal(1, list[1].a)
                  cb()
                }
              )
            })
          })
        })
      },

      remove: function (cb) {
        const cl = si.make$('lmt')
        cl.remove$({ all$: true }, function (err, foo) {
          if (err) return cb(err)
          cb()
        })
      },

      insert1st: function (cb) {
        const cl = si.make$('lmt')
        cl.p1 = 'v1'
        cl.save$(function (err, foo) {
          if (err) return cb(err)
          cb()
        })
      },

      insert2nd: function (cb) {
        const cl = si.make$('lmt')
        cl.p1 = 'v2'
        cl.save$(function (err, foo) {
          if (err) return cb(err)
          cb()
        })
      },

      insert3rd: function (cb) {
        const cl = si.make$('lmt')
        cl.p1 = 'v3'
        cl.save$(function (err, foo) {
          if (err) return cb(err)
          cb()
        })
      },

      listall: function (cb) {
        const cl = si.make({ name$: 'lmt' })
        cl.list$({}, function (err, lst) {
          if (err) return cb(err)
          Assert.equal(3, lst.length)
          cb()
        })
      },

      listlimit1skip1: function (cb) {
        const cl = si.make({ name$: 'lmt' })
        cl.list$({ limit$: 1, skip$: 1 }, function (err, lst) {
          if (err) return cb(err)
          Assert.equal(1, lst.length)
          cb()
        })
      },

      listlimit2skip3: function (cb) {
        const cl = si.make({ name$: 'lmt' })
        cl.list$({ limit$: 2, skip$: 3 }, function (err, lst) {
          if (err) return cb(err)
          Assert.equal(0, lst.length)
          cb()
        })
      },

      listlimit5skip2: function (cb) {
        const cl = si.make({ name$: 'lmt' })
        cl.list$({ limit$: 5, skip$: 2 }, function (err, lst) {
          if (err) return cb(err)
          Assert.equal(1, lst.length)
          cb()
        })
      },

      insertUpdate: function (cb) {
        const cl = si.make$('lmt')
        cl.p1 = 'value1'
        cl.p2 = 2
        cl.save$(function (err, foo) {
          if (err) return cb(err)
          Assert.ok(foo.id)
          Assert.equal(foo.p1, 'value1')
          Assert.equal(foo.p2, 2)

          delete foo.p1
          foo.p2 = 2.2

          foo.save$(function (err, foo) {
            if (err) return cb(err)

            foo.load$({ id: foo.id }, function (err, foo) {
              if (err) return cb(err)
              Assert.ok(foo.id)
              Assert.equal(foo.p1, 'value1')
              Assert.equal(foo.p2, 2.2)
              cb()
            })
          })
        })
      },

      fieldor: function (cb) {
        si.make('zed').remove$({ all$: true })
        si.make('zed', { p1: 'a', p2: 10 }).save$()
        si.make('zed', { p1: 'b', p2: 20 }).save$()
        si.make('zed', { p1: 'c', p2: 30 }).save$()
        si.make('zed', { p1: 'a', p2: 40 }).save$()
        si.ready(function () {
          si.make('zed').list$(function (err, list) {
            Assert.equal(list.length, 4)

            si.make('zed').list$({ p1: 'a' }, function (err, list) {
              //console.log(list)
              Assert.equal(list.length, 2)

              // OR on list values ($in operator)
              si.make('zed').list$({ p1: ['a', 'b'] }, function (err, list) {
                //console.log(list)
                Assert.equal(list.length, 3)

                const ids = list.map((ent) => ent.id)
                si.make('zed').list$({ id: ids }, function (err, list) {
                  //console.log(list)
                  Assert.equal(list.length, 3)

                  cb()
                })
              })
            })
          })
        })
      },
    },
    function (err, out) {
      if (err) return done(err)
      done()
    }
  )
}

describe('failed connection', function () {
  // Nothing listens on port 1.
  const script = `
    require('seneca')()
      .use('@seneca/entity')
      .use(require(${JSON.stringify(require.resolve('..'))}), {
        uri: 'mongodb://joe:secret-pw@127.0.0.1:1/?serverSelectionTimeoutMS=100',
        db: 'senecatest',
      })`

  it('ends the process with the reason', function (done) {
    const run = spawnSync(process.execPath, ['-e', script], {
      cwd: __dirname,
      encoding: 'utf8',
      timeout: 9999,
    })
    const output = run.stdout + run.stderr

    Assert.equal(run.status, 1)
    Assert.match(output, /connect ECONNREFUSED 127\.0\.0\.1:1/)
    Assert.ok(!output.includes('secret-pw'))
    done()
  })
})

const si2 = track(Seneca())

describe('mongo regular connection test', function () {
  before(function () {
    if (si2.version >= '2.0.0') {
      si2.use('@seneca/entity')
    }
    si2.use(require('..'), {
      name: 'senecatest',
      host: MONGO_HOST,
      port: MONGO_PORT,
    })

    return waitOnSeneca(si2)
  })

  it('simple test', function (done) {
    const foo = si2.make('foo')
    foo.p1 = 'v1'
    foo.p2 = 'v2'

    foo.save$(function (err, foo1) {
      Assert.ifError(err)
      Assert.ok(foo1.id != null)

      foo1.load$(foo1.id, function (err, foo2) {
        Assert.ifError(err)
        Assert.ok(foo2 != null)
        Assert.equal(foo2.id, foo1.id)
        Assert.equal(foo2.p1, 'v1')
        Assert.equal(foo2.p2, 'v2')

        done()
      })
    })
  })
})

function makeSenecaForTest(opts = {}) {
  const seneca = track(Seneca({ log: 'test' }))

  if (seneca.version >= '2.0.0') {
    seneca.use('@seneca/entity')
  }

  const { mongo_store_opts } = opts

  seneca.use(require('..'), {
    uri: 'mongodb://' + MONGO_HOST + ':' + MONGO_PORT,
    db: 'senecatest',
    ...mongo_store_opts,
  })

  return seneca
}
