"use client";
import {useEffect,useState} from "react";
import {conferirDespacho,consultar,registrar,resolver,revogarAutorizacao} from "../conferencias";
import {Fila} from "./fila";
export function Conferencia({id,versao,aprovado}:{id:string;versao:number;aprovado:boolean}){
 return <Painel key={id+":"+versao+":"+aprovado} id={id} versao={versao} aprovado={aprovado}/>;
}
function Painel({id,versao,aprovado}:{id:string;versao:number;aprovado:boolean}){
 const [dados,set]=useState<Awaited<ReturnType<typeof consultar>>>();
 const [erro,msg]=useState(""),[contador,atualizar]=useState(0),[busy,travar]=useState(false);
 useEffect(()=>{let atual=true;consultar(id,versao,aprovado).then(r=>{if(atual)set(r)}).catch(()=>{if(atual){set(undefined);msg("Conferência indisponível. Confira a designação e o segundo fator.")}});return()=>{atual=false}},[id,versao,aprovado,contador]);
 return <><section className="kzp"><h2>Autorizações da versão {versao}</h2>
 <p>Envio externo desativado.</p><p role="status">{erro}</p>
 {aprovado&&!dados?.destinos?.length&&<p>Nenhum destino confirmado para esta versão.</p>}
 {dados?.destinos?.map(x=>{
 const ambiguo=x.ambigua||dados.destinos!.some(y=>y.selo!==x.selo && y.papel===x.papel && y.vinculo===x.vinculo && y.final===x.final);
 return <form key={x.selo+":"+x.registro} action={async f=>{
 if(busy||(ambiguo&&!x.registro))return;travar(true);
 try{
 const ok=x.registro?await revogarAutorizacao(id,versao,x):await registrar(id,versao,x,String(f.get("prova")??"").trim());set(undefined);msg(ok?(x.registro?"Autorização revogada.":"Referência registrada."):"Referência recusada. Confira a versão e o destino.");atualizar(n=>n+1)}
 catch{set(undefined);msg("Não foi possível confirmar. Recarregue antes de tentar novamente.")}finally{travar(false)}
 }}>
 <strong>{x.vinculo??x.papel} · final {x.final}</strong>
 {ambiguo&&<p>Confirme o contato com a coordenação. Há dois ou mais destinos com o mesmo final.</p>}{x.registro?<><p>{ambiguo?"Autorização suspensa":"Autorização registrada"}</p><button type="submit" disabled={busy}>Revogar autorização</button>{!ambiguo&&<button type="button" disabled={busy} onClick={async()=>{
 travar(true);
 try{const ok=await conferirDespacho(id,versao,x);msg(ok?"Autorização confirmada agora. Nenhum envio realizado.":"Autorização indisponível para este destino.")}
 catch{msg("Não foi possível confirmar a autorização.")}
 finally{set(undefined);atualizar(n=>n+1);travar(false)}
 }}>Conferir autorização</button>}</>:ambiguo?null:<><label>Referência da autorização fora do chat<input required name="prova" autoComplete="off" pattern="[A-Za-z0-9_\-]{6,100}" /></label><button disabled={busy}>Registrar autorização</button></>}
 </form>})}</section>
 {dados&&<Fila status="pronto" itens={dados.itens} resolver={async(...args)=>{if(args[3].documento!==id)return "conflito";const r=await resolver(...args);if(r==="ok"||r==="conflito")atualizar(n=>n+1);return r}}/>}</>;
}
