import { expect,it } from "vitest";
import {podeAbrir,gruposDe} from "./index";
import {readFileSync} from "node:fs";
it.each(["enfermeira","coordenacao","comercial","financeiro","contadora","marketing","diretoria"] as const)("ata 17: %s",p=>{
 expect.soft(podeAbrir([p],"/manuais/abc")).toBe(p==="diretoria");
 expect.soft(podeAbrir([p],"/portal-familia")).toBe(false);
 expect.soft(gruposDe([p]).flatMap(g=>g.itens.map(i=>i.id))).not.toContain("portalFamilia");
});
it("preserva o acesso clínico e retira os atalhos",()=>{
 expect(podeAbrir(["enfermeira"],"/hoje")).toBe(true);
 expect(podeAbrir(["diretoria","coordenacao"],"/manuais")).toBe(true);
 for(const path of ["/perfil/pagamentos","/treinamentos","/manuais"]){
 expect.soft(podeAbrir(["enfermeira"],path)).toBe(false);
 expect.soft(readFileSync("src/app/(enfermeira)/perfil/page.tsx","utf8").includes('href="'+path+'"')).toBe(false);
 }
});
