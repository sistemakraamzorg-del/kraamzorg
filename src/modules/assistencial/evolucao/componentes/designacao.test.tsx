import {it,vi,expect} from "vitest";
import {render,screen} from "@testing-library/react";
import {EvolucaoFinal} from "./evolucao-final";
import type {EvolucaoDetalhe} from "@/lib/dados/tipos-evolucao";
vi.mock("../acoes",()=>({acaoDevolverEvolucao:vi.fn()}));
vi.mock("../final-acoes",()=>({acaoSalvarEvolucaoFinal:vi.fn(),acaoAprovarEvolucaoFinal:vi.fn()}));
const autorizada=vi.hoisted(()=>vi.fn());
vi.mock("../conferencias",()=>({podeAprovar:autorizada}));
it("não oferece Aprovar sem confirmação e não reaproveita autorização ao trocar de versão",async()=>{
 const tela=(versao:number)=><EvolucaoFinal restrito acompanhamentoId="a" documento="puerperal" rotulo="Materno" detalhe={{id:"r",versao,podeAprovar:true,status:"em_revisao",errosValidacao:[]} as unknown as EvolucaoDetalhe} texto="Teste" painel={{pesos:[],sinais:[],ganhoAbsolutoG:null,ganhoMedioDiarioGDia:null}} ehCoordenacao caminhoPdf="/teste"/>;
 autorizada.mockResolvedValueOnce(false).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
 const app=render(tela(1));
 expect(screen.queryByText("Aprovar")).toBeNull();
 await screen.findByText(/Aprovação restrita/);
 app.rerender(tela(2));await screen.findByText("Aprovar");
 app.rerender(tela(3));expect(screen.queryByText("Aprovar")).toBeNull();
 await screen.findByText(/Aprovação restrita/);
});
