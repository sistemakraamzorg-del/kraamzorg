import {vi,it,expect} from 'vitest'
const s=vi.hoisted(()=>({auth:vi.fn(),rpc:vi.fn()}))
vi.mock('@/lib/auth/sessao',()=>({exigirSessao:s.auth}))
vi.mock('@/lib/db/cliente-servidor',()=>({criarClienteServidor:async()=>({schema:()=>({rpc:s.rpc})})}))
import {lerFicha,salvarFicha} from './acoes'
const id='a2300000-0000-4000-8000-000000000001'
const f={endereco:'teste',cpf:'12345678909',pix:'ficticio',versao:0}
it('só diretoria com segundo fator',async()=>{
 for(const [papel,aal] of [['diretoria','aal1'],['coordenacao','aal2'],['enfermeira','aal2']]){
 s.auth.mockResolvedValue({papeis:[papel],aal})
 await expect(lerFicha(id)).rejects.toThrow()
 expect(await salvarFicha(id,f)).toBe('erro')
 }
 expect(s.rpc).not.toHaveBeenCalled()
})
it('ausência, conflito, erro e sucesso',async()=>{
 s.auth.mockResolvedValue({papeis:['diretoria'],aal:'aal2'})
 s.rpc.mockResolvedValueOnce({data:null,error:null})
 expect(await lerFicha(id)).toBeNull()
 s.rpc.mockResolvedValueOnce({error:{code:'40001'}})
 expect(await salvarFicha(id,f)).toBe('conflito')
 s.rpc.mockResolvedValueOnce({error:{code:'42501'}})
 await expect(lerFicha(id)).rejects.toThrow()
 s.rpc.mockResolvedValueOnce({data:null,error:null})
 expect(await salvarFicha(id,f)).toBe('ok')
})
