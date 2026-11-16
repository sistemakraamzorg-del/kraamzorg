/**
 * [v4.8, ação 52] Carregando uma tela da equipe: esqueleto genérico (título,
 * faixa de números e lista), sem spinner, para a pessoa ver na hora que o
 * toque funcionou enquanto os dados chegam. Cada rota de lista tem o próprio
 * `loading.tsx` que reexporta este.
 *
 * Fica de fora, de propósito, toda rota que tem tela de detalhe embaixo
 * (`/familias`, `/pipeline`, `/ocorrencias`...): um `loading.tsx` na pasta
 * vale também para as filhas, o Next devolve 200 antes de resolver a página, e
 * o detalhe que a pessoa não pode ver deixaria de responder 404. Nessas, o
 * retorno imediato é o ponto pulsando no item do menu (`IndicadorDoLink`).
 */
export default function CarregandoTela() {
  return (
    <div
      role="status"
      aria-label="Carregando a tela"
      className="flex flex-col gap-3.5 pt-2 motion-safe:animate-pulse"
    >
      <div className="bg-marinho-14 rounded-1 h-7 w-48" />
      <div className="bg-marinho-08 rounded-1 h-4 w-72 max-w-full" />
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="bg-superficie rounded-3 shadow-1 h-20" />
        ))}
      </div>
      {[0, 1, 2].map((i) => (
        <div key={i} className="bg-superficie rounded-3 shadow-1 h-28" />
      ))}
    </div>
  );
}
