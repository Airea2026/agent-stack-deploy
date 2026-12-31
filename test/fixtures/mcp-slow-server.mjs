// Server that accepts input and never answers, used to test the client timeout.
process.stdin.resume();
setInterval(() => {}, 1000);
