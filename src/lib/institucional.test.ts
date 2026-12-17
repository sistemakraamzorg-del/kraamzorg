import {expect,it,vi,afterEach} from "vitest";
import {telefoneInstitucional} from "./institucional";
afterEach(()=>{vi.unstubAllEnvs()});
it.each(["","123","ramal","+5511999999999,+5511977777777"])("não usa destino inválido %s",n=>{
 vi.stubEnv("KZ_TELEFONE_INSTITUCIONAL",n);
 expect(telefoneInstitucional()).toBe("");
});
it("usa somente a linha configurada",()=>{
 vi.stubEnv("KZ_LINHA_VALIDADA","+5511900000000");
 vi.stubEnv("KZ_TELEFONE_INSTITUCIONAL","+5511900000000");
 expect(telefoneInstitucional()).toBe("+5511900000000");
});
it("não libera telefone só por estar preenchido",()=>{
 vi.stubEnv("KZ_TELEFONE_INSTITUCIONAL","+5511900000000");
 vi.stubEnv("KZ_LINHA_VALIDADA","");
 expect(telefoneInstitucional()).toBe("");
});
