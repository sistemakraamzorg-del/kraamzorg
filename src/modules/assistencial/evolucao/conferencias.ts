"use server";
import { exigirSessao } from "@/lib/auth/sessao";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";
import type {Tentativa,Resultado} from "@/modules/privada/contratos";
import {restrito} from "./modo130";
import {z} from "zod";
const destino=z.object({ambigua:z.boolean().optional(),id:z.uuid(),papel:z.enum(["família","pediatra","obstetra"]),vinculo:z.enum(["mãe","responsável","parceiro"]).nullable(),final:z.string(),selo:z.string(),valida:z.boolean(),registro:z.uuid().nullable()});
const item=z.object({id:z.uuid(),documento:z.uuid(),versao:z.number().int(),estado:z.literal("Interrompida"),contato:z.string()});
async function api(){
 const s=await exigirSessao("/evolucoes");
 if(!s.papeis.includes("coordenacao")||s.aal!=="aal2") throw Error("Acesso negado");
 return (await criarClienteServidor()).schema("api") as unknown as {rpc:(nome:string,args:Record<string,unknown>)=>Promise<{data:unknown,error:{code:string}|null}>};
}
export async function consultar(d:string,v:number,aprovado:boolean){
 if(!restrito())return {itens:await consultarFila(d),destinos:null};
 const db=await api();
 const fila=await db.rpc("kz_fila",{d});
 if(fila.error)throw Error("Fila indisponível");
 const r=aprovado?await db.rpc("kz_destinos",{d,v}):null;
 return {itens:item.array().parse(fila.data),destinos:r&&!r.error?destino.array().parse(r.data):null};
}
export async function resolver(i:string,decisao:"aceite"|"encerrar",prova:string,original:Tentativa):Promise<Resultado>{
 const t=item.parse(original);
 if(t.id!==i)return "conflito";
 const r=await(await api()).rpc("kz_resolver",{d:t.documento,i,decisao,prova,original:t});
 return r.error?.code==="40001"?"conflito":r.error?"erro":"ok";
}
export async function registrar(d:string,v:number,x:z.infer<typeof destino>,referencia:string){
 if(!restrito())return false;
 const {id:alvo,papel:p,selo}=destino.parse(x);
 const r=await(await api()).rpc("kz_destinos",{d,v,alvo,p,selo,referencia});
 return !r.error;
}

// A fila e a aprovação exigem a mesma designação e segundo fator.
// A decisão final é reconferida dentro da transação de aprovação.
export async function podeAprovar(d:string):Promise<boolean>{
 if(!restrito())return false;
 try{
 const r=await (await api()).rpc("kz_fila",{d:z.uuid().parse(d)});
 return !r.error && Array.isArray(r.data);
 }catch{return false}
}

export async function revogarAutorizacao(d:string,v:number,x:z.infer<typeof destino>){
 if(!restrito())return false;
 const {id:alvo,papel:p,selo,registro:revogar}=destino.parse(x);
 if(!revogar)return false;
 const r=await(await api()).rpc("kz_destinos",{d,v,alvo,p,selo,revogar});
 return !r.error;
}

export async function consultarFila(d:string){
 const db=await api();
 const fila=await db.rpc("kz_fila",{d:z.uuid().parse(d)});
 if(fila.error)return [];
 return item.array().parse(fila.data);
}

export async function conferirDespacho(d:string,v:number,x:z.infer<typeof destino>){
 if(!restrito())return false;
 const {id:alvo,papel:p,selo,registro}=destino.parse(x);
 if(!registro)return false;
 const r=await(await api()).rpc("kz_pre_envio",{d,v,alvo,p,selo,registro});
 return !r.error && r.data===true;
}
