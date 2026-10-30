/**
 * Número por extenso em português do Brasil, para o contrato ("R$ 8.100,00
 * (oito mil e cem reais)", "12 (doze) dias"). Os modelos da Kraamzorg trazem
 * o valor e os dias nas duas formas. Cobre de 0 a 999.999.999.
 */

const UNIDADES = [
  "zero",
  "um",
  "dois",
  "três",
  "quatro",
  "cinco",
  "seis",
  "sete",
  "oito",
  "nove",
  "dez",
  "onze",
  "doze",
  "treze",
  "quatorze",
  "quinze",
  "dezesseis",
  "dezessete",
  "dezoito",
  "dezenove",
];
const DEZENAS = [
  "",
  "",
  "vinte",
  "trinta",
  "quarenta",
  "cinquenta",
  "sessenta",
  "setenta",
  "oitenta",
  "noventa",
];
const CENTENAS = [
  "",
  "cento",
  "duzentos",
  "trezentos",
  "quatrocentos",
  "quinhentos",
  "seiscentos",
  "setecentos",
  "oitocentos",
  "novecentos",
];

/** 1 a 999. */
function ate999(n: number): string {
  if (n === 100) return "cem";
  const c = Math.floor(n / 100);
  const resto = n % 100;
  const partes: string[] = [];
  if (c > 0) partes.push(CENTENAS[c]!);
  if (resto > 0) {
    partes.push(
      resto < 20
        ? UNIDADES[resto]!
        : [
            DEZENAS[Math.floor(resto / 10)]!,
            resto % 10 ? UNIDADES[resto % 10]! : "",
          ]
            .filter(Boolean)
            .join(" e "),
    );
  }
  return partes.join(" e ");
}

export function numeroPorExtenso(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 999_999_999) {
    throw new RangeError("numeroPorExtenso: fora de 0 a 999.999.999");
  }
  if (n === 0) return "zero";
  const milhoes = Math.floor(n / 1_000_000);
  const milhares = Math.floor((n % 1_000_000) / 1000);
  const resto = n % 1000;
  const blocos: string[] = [];
  if (milhoes > 0) {
    blocos.push(`${ate999(milhoes)} ${milhoes === 1 ? "milhão" : "milhões"}`);
  }
  if (milhares > 0) {
    blocos.push(milhares === 1 ? "mil" : `${ate999(milhares)} mil`);
  }
  if (resto > 0) blocos.push(ate999(resto));
  // "e" entre os dois últimos blocos quando o último é de centena redonda ou
  // menor que cem ("mil e cem", "dois mil e quinhentos", "mil e um").
  const ultimo = resto > 0 ? resto : milhares > 0 ? milhares * 1000 : 0;
  const ligaComE = blocos.length > 1 && (ultimo < 100 || ultimo % 100 === 0);
  if (!ligaComE) return blocos.join(" ");
  return `${blocos.slice(0, -1).join(" ")} e ${blocos[blocos.length - 1]}`;
}

/** "12 (doze)". */
export function numeroComExtenso(n: number): string {
  return `${n} (${numeroPorExtenso(n)})`;
}

/** 810000 → "R$ 8.100,00 (oito mil e cem reais)". */
export function valorPorExtenso(centavos: number): string {
  const reais = Math.floor(centavos / 100);
  const cents = centavos % 100;
  const numero = new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(centavos / 100);
  const partes: string[] = [];
  if (reais > 0 || cents === 0) {
    partes.push(
      `${numeroPorExtenso(reais)} ${reais === 1 ? "real" : milhaoOuMais(reais) ? "de reais" : "reais"}`,
    );
  }
  if (cents > 0) {
    partes.push(
      `${numeroPorExtenso(cents)} ${cents === 1 ? "centavo" : "centavos"}`,
    );
  }
  return `R$ ${numero} (${partes.join(" e ")})`;
}

/** "um milhão de reais": milhão redondo pede "de". */
function milhaoOuMais(reais: number): boolean {
  return reais >= 1_000_000 && reais % 1_000_000 === 0;
}
