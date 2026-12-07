// オンライン対戦テスト用のシグナリングサーバー(PeerJS)。127.0.0.1:9000 で待ち受ける
const { PeerServer } = require('peer');
PeerServer({ port: 9000, host: '127.0.0.1', path: '/' }, () => console.log('peer server on 9000'));
