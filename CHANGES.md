# Changes

## 6.0.0 2026-11-20

The first version published as `@seneca/mongo-store`; versions up to
5.0.1 were published as `seneca-mongo-store`. 5.1.0 was prepared but not
published; its changes are part of this version.

* Seneca 4: the peer dependency is `seneca` `^4.0.0` (was
  `>=3 || >=4.0.0-rc5`). Seneca 3 users stay on `seneca-mongo-store@5`.
* Renamed from `seneca-mongo-store` to `@seneca/mongo-store`.
* Node.js 24 or later (`engines.node` `>=24`).
* New peer dependency `@seneca/entity` `^29.0.0`, the entity plugin for
  Seneca 4. Load it before the store, by its full name. The store
  registers through its `entity/init` export; the `seneca.store.init`
  fallback for Seneca 3 is removed. Without the entity plugin the store
  now stops at load with a message that says to load `@seneca/entity`
  first, instead of `store_init is not a function`.
* Breaking: the store uses the `mongodb` driver 8 (it was 3.7, which is no
  longer maintained and has security advisories). It needs a MongoDB
  server of version 4.4 or later. Entity calls, options and queries work as
  before. Code that uses the driver itself, through `native$` or
  `seneca.export('mongo-store').mongo()`, has to use promises: the driver
  takes no callbacks. The driver refuses a connection URI with an option
  that it does not know, such as `useUnifiedTopology`.
* `limit$` and `skip$` can be numbers as text, such as `'10'`. MongoDB
  refused them. A `BigInt` value can be saved, and loads as a number.
* When the store cannot connect, the fatal error has the reason, such as
  `connect ECONNREFUSED`, and the process ends. The error was only
  `connect`, and the process kept running.
* An error in `native$` is replied once. It was replied twice.
* Tests use `@seneca/entity` 29 and `@seneca/store-test` 7, loaded by
  full name (B14), and were run against MongoDB 7.0. Removed the
  development dependencies `seneca-entity` and `seneca-store-test`.
* Tests run on the Node.js test runner (`node --test`) with
  `node:assert/strict`. `@hapi/lab` and `@hapi/code` are removed from
  the development dependencies. The 148 tests are the same, with four new
  ones for the driver change. `npm test`
  keeps the 85% line coverage threshold. The repository has an `.nvmrc`
  that selects Node.js 24.
* README and docs: install `seneca@^4` and `@seneca/entity`, load
  plugins by full name, Node.js 24 (trap T18).
* `CHANGES.md` is listed in `files`; `publishConfig.access` is `public`.

## 5.1.0 2026-10-08 (not published)

* Seneca 4 prerelease support: the store uses the `entity/init` export of
  seneca-entity 28 when `seneca.store` is not available, and falls back to
  `seneca.store.init` for older seneca-entity versions.
* Node 24 and 22; tested against MongoDB 9.0 (`mongodb` driver 3.7 kept).
* Tests: `@hapi/lab` 26 (lint step dropped, it no longer runs under ESLint 9),
  seneca-store-test 6, every Seneca instance closed after the run, connection
  read from `SENECA_TEST_MONGO_HOST` / `SENECA_TEST_MONGO_PORT`.
* `docker-compose.yml` with `npm run services:up` / `services:down` replaces
  the Dockerfile and the `build`/`start`/`stop` scripts; Travis and coveralls
  removed; CI workflow delivered in `.patches/`.
* Documentation reorganized into `docs/` (tutorial, how-to, reference,
  explanation).

## 1.1.0 2016-08-27

* Added Seneca 3 and Node 6 support
* Dropped Node 0.10, 0.12, 5 support
* Updated dependencies

## 1.0.0 2016-08-08

* Updated mongodb to 2.2.5
* Updated dependencies
* Options 2.0 style, connect URI support
* Ehanced error reporting
* Ehanced tests
