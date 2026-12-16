// Migrações de dados que rodam depois de abrir o banco (o esquema fica em conexao.js).
import { transacao } from './conexao.js';
import { criarOcupacao, paraVideo } from '../../modules/relatorio/ocupacao.js';
import { criarVideosRepository } from '../../modules/videos/videos.repository.js';
import { criarCoberturasRepository } from '../../modules/sessoes/coberturas.repository.js';
import { criarSessoesRepository } from '../../modules/sessoes/sessoes.repository.js';
import { preencherPulos, fmtDur } from '../../../public/js/faixas.js';

// Uma vez só: as contagens feitas antes da regra dos avanços ficaram com buracos de 5 s
// (seta →). Preenche esses buracos do mesmo jeito que a regra nova faz.
function preencherPulosAntigos(db) {
  if (db.prepare('PRAGMA user_version').get().user_version >= 2) return;
  // Reaproveita as mesmas contas de ocupação da API, montadas direto sobre este banco
  const ocupacao = criarOcupacao({
    videos: criarVideosRepository(db),
    coberturas: criarCoberturasRepository(db),
    sessoes: criarSessoesRepository(db),
  });
  let corrigidas = 0,
    segundos = 0;
  transacao(db, () => {
    for (const p of db.prepare('SELECT * FROM projetos').all()) {
      const vids = ocupacao.iniciosDoProjeto(p);
      for (const s of db.prepare("SELECT * FROM sessoes WHERE projeto_id = ? AND status <> 'descartada'").all(p.id)) {
        const cob = db
          .prepare('SELECT ini, fim FROM coberturas WHERE sessao_id = ?')
          .all(s.id)
          .map(c => [c.ini, c.fim]);
        if (cob.length < 2) continue;
        const vv = vids.get(s.video_id);
        const bloq =
          !s.substitui && vv && vv.inicio != null
            ? paraVideo(ocupacao.trechosContados(s.movimento_id, vids, { exceto: s.id }), vv.inicio)
            : [];
        const novo = preencherPulos(cob, bloq);
        const antes = cob.reduce((t, [a, b]) => t + b - a, 0),
          depois = novo.reduce((t, [a, b]) => t + b - a, 0);
        if (depois - antes < 0.01) continue;
        db.prepare('DELETE FROM coberturas WHERE sessao_id = ?').run(s.id);
        for (const [a, b] of novo)
          db.prepare('INSERT INTO coberturas (sessao_id, ini, fim) VALUES (?, ?, ?)').run(s.id, a, b);
        corrigidas++;
        segundos += depois - antes;
      }
    }
    db.exec('PRAGMA user_version = 2');
  });
  if (corrigidas)
    console.log(
      'Avanços de vídeo das contagens antigas passaram a contar como assistidos: ' +
        corrigidas +
        ' contagens, ' +
        fmtDur(segundos) +
        ' a mais.',
    );
}

// Chamada pelo server.js depois de abrirBanco (e pelos testes). Usa PRAGMA user_version para rodar cada uma só uma vez.
export function migrarDados(db) {
  preencherPulosAntigos(db);
}
