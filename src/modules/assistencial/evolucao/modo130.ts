import "server-only";
export const restrito = () => process.env.KZ_RELATORIO_130 === "1";
export function bloquearLegado(){
 if(restrito()) throw Error("Falta autorização específica para o destino e a versão.");
}
