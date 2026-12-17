import {expect,it,vi} from "vitest";
import {render,screen,within} from "@testing-library/react";
import {Conferencia} from "./autorizacoes";
vi.mock("./fila",()=>({Fila:()=>null}));
vi.mock("../conferencias",()=>({consultar:async()=>({itens:[],destinos:["mãe","parceiro","responsável","responsável"].map((vinculo,i)=>({papel:"família",vinculo,selo:String(i),final:"1234",valida:false,registro:null}))})}));
it("valida o atributo renderizado em modo v",async()=>{
 render(<Conferencia id="r" versao={3} aprovado/>);
 const campo=(await screen.findAllByRole("textbox"))[0] as HTMLInputElement;
 const re=new RegExp("^(?:"+campo.pattern+")$","v");
 for(const valor of ["ABC-12","abc_12","a".repeat(100)])expect(re.test(valor)).toBe(true);
 for(const valor of ["a".repeat(101),"abc!12","abc 12","abc12","abc\\12"])expect(re.test(valor)).toBe(false);
});
it("distingue vínculos e bloqueia finais ainda ambíguos",async()=>{
 render(<Conferencia id="r" versao={3} aprovado/>);
 expect(await screen.findByText(/mãe · final 1234/)).toBeTruthy();
 expect(screen.getByText(/parceiro · final 1234/)).toBeTruthy();
 for(const nome of screen.getAllByText(/responsável · final 1234/)){
 const form=within(nome.closest("form")!);
 expect(form.queryByRole("button")).toBeNull();
 expect(form.getByText(/Confirme o contato/)).toBeTruthy();
 }
});
