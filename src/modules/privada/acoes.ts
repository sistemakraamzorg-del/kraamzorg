"use server";
import { exigirSessao } from "@/lib/auth/sessao";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";
import { z } from "zod";
import type { Ficha, Resultado } from "./contratos";
const dados = z.object({
 cpf:z.string().regex(/^\d{11}$/), pix:z.string().trim().min(1).max(128),
 endereco:z.string().trim().min(1).max(500), versao:z.number().int().nonnegative()
});
async function api(id:string){
 const sessao=await exigirSessao("/equipe");
 if(!z.uuid().safeParse(id).success || !sessao.papeis.includes("diretoria") || sessao.aal!=="aal2") throw Error("Acesso negado");
 return (await criarClienteServidor()).schema("api") as unknown as {rpc:(nome:string,args:Record<string,unknown>)=>Promise<{data:unknown,error:{code:string}|null}>};
}
export async function lerFicha(id:string):Promise<Ficha|null>{
 const r=await (await api(id)).rpc("ficha_restrita",{p_id:id});
 if(r.error) throw Error("Não foi possível ler a ficha.");
 return r.data===null?null:dados.parse(r.data);
}
export async function salvarFicha(id:string,f:Ficha):Promise<Resultado>{
 try{
 const v=dados.parse(f);
 const r=await (await api(id)).rpc("guardar_ficha_restrita",{p_id:id,p_pix:v.pix,p_cpf:v.cpf,p_endereco:v.endereco,p_versao:v.versao});
 return r.error?.code==="40001"?"conflito":r.error?"erro":"ok";
 }catch{return "erro"}
}
