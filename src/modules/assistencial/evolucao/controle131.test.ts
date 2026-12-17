// @vitest-environment node
import {it,vi,expect,afterEach} from "vitest";
vi.mock("server-only",()=>({}));
vi.mock("next/cache",()=>({revalidatePath:vi.fn()}));
const rpc=vi.hoisted(()=>vi.fn());
const legado=vi.hoisted(()=>vi.fn(()=>{throw Error("legado")}));
vi.mock("@/lib/auth/sessao",()=>({exigirSessao:async()=>({papeis:["coordenacao"],aal:"aal2"})}));
vi.mock("@/lib/db/cliente-servidor",()=>({criarClienteServidor:async()=>({schema:()=>({rpc})})}));
vi.mock("@/lib/dados/fabrica",()=>({obterRepositorios:legado}));
import {acaoAprovarEvolucaoFinal,acaoCompartilharEvolucao} from "./final-acoes";
import {acaoAprovarEEnviar,acaoReenviarEvolucao} from "./acoes";
import {enviarEvolucao} from "./envio";
import * as c from "./conferencias";
const d="11111111-1111-4111-8111-111111111111";
const x={id:d,papel:"família" as const,vinculo:"mãe" as const,final:"1111",registro:d,selo:"a".repeat(64),valida:false,ambigua:true};
afterEach(()=>{vi.unstubAllEnvs();vi.clearAllMocks()});
it("sem configuração não chama as novas funções",async()=>{
 vi.stubEnv("KZ_RELATORIO_130","");
 expect(await c.registrar(d,3,x,"prova01")).toBe(false);
 expect(rpc).not.toHaveBeenCalled();
});
it("modo restrito bloqueia sem destino antes de consultar dados, aprovar ou criar link",async()=>{
 vi.stubEnv("KZ_RELATORIO_130","1");
 for(const r of [await acaoCompartilharEvolucao(d),await acaoAprovarEEnviar(d,3),await acaoReenviarEvolucao(d)])expect(r).toHaveProperty("erro");
 await expect(enviarEvolucao(d,{evolucoes:{dadosEnvio:legado}} as never)).rejects.toThrow(/destino/);
 expect(legado).not.toHaveBeenCalled();
});
it("aprova versão sem aviso e reconsulta a cada decisão",async()=>{
 vi.stubEnv("KZ_RELATORIO_130","1");
 rpc.mockResolvedValueOnce({data:{id:d,status:"aprovado"},error:null});
 expect(await acaoAprovarEvolucaoFinal(d,3)).toHaveProperty("sucesso");
 expect(rpc).toHaveBeenCalledWith("kz_aprovar130",{p_relatorio_id:d,p_versao_base:3});
 rpc.mockResolvedValueOnce({data:true,error:null}).mockResolvedValueOnce({data:false,error:null}).mockResolvedValueOnce({error:{code:"40001"}});
 for(const v of [true,false,false])expect(await c.conferirDespacho(d,3,x)).toBe(v);
 expect(rpc).toHaveBeenCalledWith("kz_pre_envio",{d,v:3,alvo:d,p:x.papel,selo:x.selo,registro:d});
 rpc.mockResolvedValueOnce({data:[],error:null});
 expect(await c.revogarAutorizacao(d,3,x)).toBe(true);
 expect(rpc).toHaveBeenCalledWith("kz_destinos",{d,v:3,alvo:d,p:x.papel,selo:x.selo,revogar:d});
 expect(legado).not.toHaveBeenCalled();
});
