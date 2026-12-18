// Nó 30 "Preparar Envio" do fluxo 3 (PRD 19.4 e 11.11 itens 3 e 8). Função
// pura: recebe o texto já validado e a situação da apresentação e devolve a
// lista de envios, na ordem em que saem. O build embute este arquivo no nó
// Code; os testes importam a mesma função.
//
// Regras:
// - `[SILENCIO]` em qualquer posição do texto encerra: nada sai (v4.2).
// - No máximo `maxBlocos` blocos de cerca de `tamanhoAlvo` caracteres (padrão
//   três e 280; o motor nativo passa `agente_envio`), sem quebrar frase. Cada
//   parágrafo do modelo (separado por linha em branco) vira bloco; parágrafo
//   longo é dividido por frase, e a lista de tópicos entre tópicos, nunca no meio
//   de um (12/12); acima do limite, junta o par vizinho de menor tamanho somado,
//   primeiro dentro do mesmo parágrafo e por último o par que envolve a lista
//   (12/12).
// - A apresentação sai antes do primeiro bloco com valor em reais, "R$" ou
//   "4.200 reais" / "4x de 1.050" (item 3; o mesmo detector do validador), ou antes
//   da frase que termina em dois-pontos e apresenta esse bloco (12/12), salvo se o
//   mesmo arquivo saiu dentro de `pdf_reenvio_janela_horas` (sem o parâmetro,
//   zero: sempre sai). Com `[ENVIAR_APRESENTACAO]` sozinho numa linha, sai
//   sempre, naquele ponto. Uma apresentação por resposta.
// - Sem o arquivo da apresentação (parâmetro `pdf_apresentacao` vazio), valor
//   nenhum sai: nada é enviado e o fluxo abre a transferência
//   (`faltou_apresentacao`).
// - Digitação simulada por bloco (item 8): de `digitacaoMinimaMs` a
//   `digitacaoMaximaMs`, proporcional ao tamanho do bloco.

import { dividirEmBlocos } from './dividir-blocos.js';
import { temSilencio, MARCA_APRESENTACAO_LINHA } from './marcas-sistema.js';
import { encontrarValores } from './validar-resposta.js';

const TAMANHO_ALVO = 280;
const MAX_BLOCOS = 3;

// Blocos com a marca de apresentação antes de cada um (a marca no fim fica
// em `apresentacaoNoFim`).
export function montarBlocos(texto, { tamanhoAlvo = TAMANHO_ALVO, maxBlocos = MAX_BLOCOS } = {}) {
  const pedacos = [];
  let marcaPendente = false;
  // Pedaços do mesmo parágrafo têm o mesmo grupo: no excedente seguem na mesma linha.
  let grupo = 0;
  for (const paragrafo of String(texto ?? '').split(/\n[ \t]*\n/)) {
    const linhas = [];
    for (const linha of paragrafo.split('\n')) {
      if (MARCA_APRESENTACAO_LINHA.test(linha)) {
        if (linhas.length > 0) {
          pedacos.push({ texto: linhas.join('\n').trim(), apresentacaoAntes: marcaPendente, grupo });
          grupo += 1;
          linhas.length = 0;
          marcaPendente = false;
        }
        marcaPendente = true;
      } else if (linha.trim()) {
        linhas.push(linha.trim());
      }
    }
    const conteudo = linhas.join('\n').trim();
    if (!conteudo) continue;
    if (ehListaDeTopicos(conteudo)) {
      // [12/12] Lista longa se divide (D-33): cinco tópicos numa bolha só chegavam como
      // bloco. Cada parte tem grupo próprio, para o excedente juntá-las com linha em branco.
      partesDaLista(linhas, tamanhoAlvo).forEach((parte, indice) => {
        pedacos.push({ texto: parte, apresentacaoAntes: indice === 0 && marcaPendente, grupo, lista: true });
        grupo += 1;
      });
      marcaPendente = false;
      continue;
    }
    const partes = dividirEmBlocos(conteudo, { tamanhoAlvo, maxBlocos: Number.MAX_SAFE_INTEGER });
    partes.forEach((parte, indice) => {
      pedacos.push({ texto: parte, apresentacaoAntes: indice === 0 && marcaPendente, grupo });
    });
    grupo += 1;
    marcaPendente = false;
  }

  // Acima de maxBlocos, junta o par vizinho de menor tamanho somado (12/12: juntar a
  // partir do fim deixava bolhas de 30 letras no começo e uma de 300 no meio). Primeiro
  // pedaços do mesmo parágrafo, depois parágrafos vizinhos, sem lista; depois a
  // introdução ou outra parte entrando na lista; o que vem depois da lista (o convite)
  // só gruda nela em último caso. Frase do mesmo parágrafo continua na linha;
  // parágrafo diferente vem depois de uma linha em branco.
  const blocos = pedacos.map((pedaco) => ({
    ...pedaco,
    lista: pedaco.lista === true,
    grupoInicio: pedaco.grupo,
    grupoFim: pedaco.grupo,
  }));
  while (blocos.length > maxBlocos) {
    const pares = blocos.slice(1).map((_, j) => j);
    const soma = (j) => blocos[j].texto.length + blocos[j + 1].texto.length;
    const menor = (candidatos) => candidatos.reduce((m, j) => (m < 0 || soma(j) < soma(m) ? j : m), -1);
    const semLista = pares.filter((j) => !blocos[j].lista && !blocos[j + 1].lista);
    let i = menor(semLista.filter((j) => blocos[j].grupoFim === blocos[j + 1].grupoInicio));
    if (i < 0) i = menor(semLista);
    if (i < 0) i = menor(pares.filter((j) => blocos[j + 1].lista));
    if (i < 0) i = menor(pares);
    const [a, b] = [blocos[i], blocos[i + 1]];
    blocos.splice(i, 2, {
      texto: `${a.texto}${a.grupoFim === b.grupoInicio ? ' ' : '\n\n'}${b.texto}`,
      apresentacaoAntes: a.apresentacaoAntes || b.apresentacaoAntes,
      lista: a.lista || b.lista,
      grupoInicio: a.grupoInicio,
      grupoFim: b.grupoFim,
    });
  }
  return {
    blocos: blocos.map(({ texto: t, apresentacaoAntes, lista }) => ({ texto: t, apresentacaoAntes, lista })),
    apresentacaoNoFim: marcaPendente,
  };
}

// Tópicos (prompt 1.4): o modelo escreve "Nome: essencial", um por linha, sem
// marcador (o validador tira hífen e número). Num parágrafo com duas linhas ou
// mais nesse formato, o sistema põe uma linha em branco entre as linhas, para a
// família bater o olho no WhatsApp (pedido da agência em 12/12). [Ata 17/12, item
// 14] Sem traço nem bolinha: marcador que vier do modelo sai.
// ponytail: o "Nome:" é heurístico (até 60 letras antes dos dois pontos, sem
// ponto final); se pegar linha errada, apertar aqui.
const MARCADOR = /^[•*-]\s+/;
const LINHA_TOPICO = /^[^:.!?\n]{2,60}:\s+\S/;
const PARAGRAFO = /\n[ \t]*\n/;

function ehTopico(linha) {
  return LINHA_TOPICO.test(linha.trim().replace(MARCADOR, ''));
}

// Lista de tópicos: duas linhas de tópico ou mais dentro do mesmo parágrafo. A parte
// de uma lista dividida (`lista`) conta com um tópico só.
function paragrafoEhLista(paragrafo, minimo = 2) {
  return paragrafo.split('\n').filter(ehTopico).length >= minimo;
}

function ehListaDeTopicos(texto, minimo = 2) {
  return String(texto ?? '').split(PARAGRAFO).some((paragrafo) => paragrafoEhLista(paragrafo, minimo));
}

// Tópicos se juntam enquanto cabem no tamanho alvo; tópico maior que o alvo fica
// sozinho. Linha que não é tópico (a introdução, por exemplo) fica com a parte atual.
function partesDaLista(linhas, tamanhoAlvo) {
  const partes = [];
  let atual = [];
  for (const linha of linhas) {
    if (ehTopico(linha) && atual.some(ehTopico) && [...atual, linha].join('\n').length > tamanhoAlvo) {
      partes.push(atual.join('\n'));
      atual = [];
    }
    atual.push(linha);
  }
  if (atual.length > 0) partes.push(atual.join('\n'));
  return partes;
}

export function formatarTopicos(texto, { lista = false } = {}) {
  const minimo = lista ? 1 : 2;
  if (!ehListaDeTopicos(texto, minimo)) return texto;
  return String(texto)
    .split(PARAGRAFO)
    .map((paragrafo) =>
      paragrafoEhLista(paragrafo, minimo)
        ? paragrafo
            .split('\n')
            .map((linha) => linha.trim())
            .filter(Boolean)
            .map((linha) => (ehTopico(linha) ? linha.replace(MARCADOR, '') : linha))
            .join('\n\n')
        : paragrafo.trim(),
    )
    .filter(Boolean)
    .join('\n\n');
}

function horasDesde(isoData, agora) {
  const momento = Date.parse(isoData);
  const referencia = Date.parse(agora);
  if (!Number.isFinite(momento) || !Number.isFinite(referencia)) return Infinity;
  return (referencia - momento) / 3600000;
}

// A apresentação sai por causa de valor? Janela zero (ou ausente) = sempre.
export function apresentacaoPorValorSai(pdf = {}, agora) {
  const janela = Number(pdf.reenvio_janela_horas);
  if (!Number.isFinite(janela) || janela <= 0) return true;
  if (!pdf.enviado_em) return true;
  return horasDesde(pdf.enviado_em, agora) >= janela;
}

export function tempoDeDigitacao(texto, { minimoMs, maximoMs, tamanhoAlvo = TAMANHO_ALVO }) {
  const minimo = Number(minimoMs);
  const maximo = Number(maximoMs);
  if (!Number.isFinite(minimo) || !Number.isFinite(maximo) || maximo < minimo) return 0;
  const proporcao = Math.min(1, String(texto ?? '').length / tamanhoAlvo);
  return Math.round(minimo + (maximo - minimo) * proporcao);
}

// [R7] `tamanhoAlvo` e `maxBlocos` são opcionais: o motor nativo da Isadora os lê
// de `parametro.agente_envio` (D-33, mensagens curtas); o n8n não os
// passa e segue com os valores de sempre.
export function prepararEnvio({
  texto,
  pdf = {},
  agora,
  digitacao = {},
  intervaloSegundos = 0,
  tamanhoAlvo = TAMANHO_ALVO,
  maxBlocos = MAX_BLOCOS,
}) {
  if (temSilencio(texto)) {
    return { silencio: true, envios: [], blocos: [], tem_envio: false, apresentacao: null, faltou_apresentacao: false };
  }

  const { blocos, apresentacaoNoFim } = montarBlocos(texto, { tamanhoAlvo, maxBlocos });
  // Mesmo detector de valor do validador: preço sem "R$" também pede a apresentação.
  let indiceValor = blocos.findIndex((bloco) => /R\$/.test(bloco.texto) || encontrarValores(bloco.texto).length > 0);
  // [12/12] A frase que apresenta os valores ("... no cartão:") vem antes deles: a
  // apresentação sai antes dela, para "Te mandei a apresentação" não chegar antes do arquivo.
  if (indiceValor > 0 && /:\s*$/.test(blocos[indiceValor - 1].texto)) indiceValor -= 1;
  const indicePedido = blocos.findIndex((bloco) => bloco.apresentacaoAntes);
  const candidatos = [];
  if (indicePedido >= 0) candidatos.push({ indice: indicePedido, motivo: 'pedido' });
  else if (apresentacaoNoFim) candidatos.push({ indice: blocos.length, motivo: 'pedido' });
  if (indiceValor >= 0 && apresentacaoPorValorSai(pdf, agora)) candidatos.push({ indice: indiceValor, motivo: 'valor' });
  candidatos.sort((a, b) => a.indice - b.indice);
  const apresentacao = candidatos[0] ?? null;

  const arquivo = typeof pdf.url === 'string' && pdf.url.trim() ? pdf.url.trim() : '';
  if (apresentacao && !arquivo) {
    return {
      silencio: false,
      envios: [],
      blocos: blocos.map((bloco) => bloco.texto),
      tem_envio: false,
      apresentacao: null,
      faltou_apresentacao: true,
    };
  }

  const envios = [];
  const documento = {
    tipo: 'documento',
    arquivo,
    nome_arquivo: typeof pdf.nome_arquivo === 'string' ? pdf.nome_arquivo.trim() : '',
    espera_segundos: intervaloSegundos,
  };
  // [12/12] A frase que termina em dois-pontos e as partes da lista são uma unidade:
  // `continua` diz ao envio que não pare ali quando a família escreve no meio (o envio
  // parou antes dos valores e a volta seguinte comentou a própria mensagem cortada).
  const abre = (bloco) => !!bloco && /:\s*$/.test(bloco.texto);
  blocos.forEach((bloco, indice) => {
    const anterior = blocos[indice - 1];
    const continua = abre(anterior) || (bloco.lista && anterior?.lista === true);
    if (apresentacao && apresentacao.indice === indice) envios.push({ ...documento, continua });
    envios.push({
      tipo: 'texto',
      texto: formatarTopicos(bloco.texto, { lista: bloco.lista }),
      delay_ms: tempoDeDigitacao(bloco.texto, { minimoMs: digitacao.minimoMs, maximoMs: digitacao.maximoMs, tamanhoAlvo }),
      espera_segundos: intervaloSegundos,
      continua,
    });
  });
  if (apresentacao && apresentacao.indice >= blocos.length) envios.push({ ...documento, continua: abre(blocos.at(-1)) });

  envios.forEach((envio, ordem) => {
    envio.ordem = ordem;
  });

  return {
    silencio: false,
    envios,
    blocos: blocos.map((bloco) => bloco.texto),
    tem_envio: envios.length > 0,
    apresentacao: apresentacao ? apresentacao.motivo : null,
    faltou_apresentacao: false,
  };
}
