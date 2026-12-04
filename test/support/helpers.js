// Registers a callback style test, func(fin), with script.it, where
// script is the node:test module. The test function returns a promise
// that settles at the first call of fin, as the promisified function
// did under @hapi/lab. It takes no arguments: node:test runs a function
// with two parameters as a callback test, which must not return a
// promise.
function make_it(script) {
  return function it(name, opts, func) {
    if ('function' === typeof opts) {
      func = opts
      opts = {}
    }

    script.it(name, opts, function () {
      return new Promise((resolve, reject) => {
        func((err) => (err ? reject(err) : resolve()))
      })
    })
  }
}


module.exports = { make_it }
