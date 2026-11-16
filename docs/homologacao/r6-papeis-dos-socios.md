# Roteiro: papéis dos sócios (Revisão 2, ação 43)

Decisão da reunião de 10/11/2026 (PRD 13 [v4.8]): a Edilaine fica com todos os papéis, inclusive Enfermeira, porque precisa poder atender quando necessário; o Leonardo fica com todos, menos Enfermeira.

Este roteiro é feito pela tela, em homologação e depois em produção. Nenhum e-mail, telefone ou identificador de pessoa entra no repositório, no seed ou em migration: os dois já têm login e a mudança é só de papel e de vínculo.

## Antes de começar

- Quem executa precisa estar com o papel Diretoria e com a sessão confirmada pelo código do aplicativo de verificação (o sistema pede sozinho ao abrir a tela).
- A migration 0057 (papéis por pessoa e login da profissional) precisa estar aplicada. Em homologação já está.
- Faça com o login do Leonardo, ou com outro login de Diretoria. Ninguém tira de si o papel de Diretoria: o sistema recusa.

## Passo 1. Leonardo: todos os papéis, menos Enfermeira

1. Abra o menu Mais e entre em **Acessos ao sistema** (`/sessoes`).
2. Na linha do Leonardo, toque em **Alterar papéis**.
3. Marque Comercial, Financeiro, Marketing, Coordenação e Diretoria. Deixe **Enfermeira desmarcada**.
4. Salve. A linha passa a mostrar os cinco papéis.

## Passo 2. Edilaine: todos os papéis, inclusive Enfermeira

1. Ainda em **Acessos ao sistema**, na linha da Edilaine, toque em **Alterar papéis**.
2. Marque Comercial, Enfermeira, Financeiro, Marketing, Coordenação e Diretoria.
3. Salve. A linha passa a mostrar os seis papéis.

Sobre o papel **Contadora**: ele é o acesso restrito da contabilidade externa (0066). Os acessos se somam, então ele não acrescenta nada a quem já é Diretoria e Financeiro. Fica desmarcado nos dois, a não ser que a Kraamzorg peça o contrário.

## Passo 3. Ligar o login da Edilaine ao cadastro de profissional

O papel Enfermeira sozinho não mostra família nenhuma: a enfermeira vê só as famílias designadas ao cadastro de profissional ligado ao login dela. Sem este passo a Edilaine entra no portal da enfermeira e encontra tudo vazio.

1. Abra **Equipe** (`/equipe`).
2. Se a Edilaine já tem cadastro de profissional, abra o cadastro e toque em editar. Se não tem, toque em **Nova profissional**.
3. Em **Função**, escolha Enfermeira obstetra ou Enfermeira neonatal, a que for a dela. Com a função Coordenação o cadastro não aparece entre as enfermeiras na hora de designar.
4. Preencha conselho, regiões em que atende e os demais campos como nos outros cadastros.
5. Em **Login da profissional**, escolha o login da Edilaine. A lista só mostra quem já tem o papel Enfermeira ou Coordenação e ainda não está ligado a um cadastro, por isso o passo 2 vem antes.
6. Em **Situação**, deixe ativa e salve.

Trocar ou tirar um login já ligado a um cadastro é só com a Diretoria.

## Como conferir

1. Em **Acessos ao sistema**, as duas linhas mostram os papéis dos passos 1 e 2.
2. Com o login da Edilaine: ela continua entrando pelo Início da gestão (quem tem outro papel além de Enfermeira não cai direto no portal). No menu, em Operação, aparece o item **Hoje**, que abre o dia de atendimento dela. Sem família designada, o Hoje abre vazio, sem erro.
3. No **Radar**, abra uma família com nascimento registrado e sem titular: a Edilaine aparece entre as enfermeiras para registrar a designação. Registre, entre com o login dela e confira que a família aparece no Hoje.
4. Com o login do Leonardo: o item Hoje do atendimento não aparece no menu, `/hoje` não abre, e ele não aparece entre as enfermeiras do Radar.
5. Desfaça a designação de teste do item 3 pela mesma tela (trocar a enfermeira, com motivo), se ela foi feita em família de homologação que não devia ficar com a Edilaine.

## Se algo travar

- "Só a diretoria altera os papéis": o login que está executando não tem Diretoria.
- O sistema pede o código de verificação e volta para a tela: é o esperado, a mudança de papel exige a sessão confirmada.
- A Edilaine não aparece no Radar entre as enfermeiras: confira a função, a situação ativa e a região do cadastro dela.
- Uma configuração aparece travada para edição: isso é a ação 44 da ata, de outra frente.
