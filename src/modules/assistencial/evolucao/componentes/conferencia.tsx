"use client";
import {useEffect,useState} from "react";
import {consultarFila,resolver} from "../conferencias";
import {Fila} from "./fila";
import "@/modules/privada/paineis.css";

export function Conferencia({id}:{id:string}){
 const [itens,set]=useState<Awaited<ReturnType<typeof consultarFila>>>([]);
 const [revisao,atualizar]=useState(0);
 useEffect(()=>{
   let atual=true;
   consultarFila(id).then(r=>{if(atual)set(r)}).catch(()=>{if(atual)set([])});
   return ()=>{atual=false};
 },[id,revisao]);
 if(!itens.length)return null;
 return <Fila status="pronto" itens={itens} resolver={async(i,decisao,prova,original)=>{
   if(original.documento!==id)return "conflito";
   const r=await resolver(i,decisao,prova,original);
   if(r==="ok"||r==="conflito")atualizar(n=>n+1);
   return r;
 }}/>;
}
