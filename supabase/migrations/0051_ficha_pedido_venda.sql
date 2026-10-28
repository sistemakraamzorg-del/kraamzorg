-- =============================================================================
-- 0051_ficha_pedido_venda.sql
--
-- Ficha de pedido de venda (reunião de 15/10, desenho em
-- docs/sessoes/ficha-pedido.md). A família preenche uma ficha (o formulário
-- seguro do P30, estendido) escolhendo pacote e forma de pagamento; o
-- comercial revisa e aprova o pedido; o contrato e o link de pagamento saem
-- juntos; a venda só é realizada com os dois fatos: contrato assinado e
-- pagamento confirmado.
--
--   1. Colunas novas em contrato e pessoa_dados_contrato (auditadas).
--   2. Transições manuais do P1 para o P2 ganho (pedido de venda).
--   3. Parâmetros: ficha_pedido e o modelo de contrato adaptado dos três
--      modelos da Kraamzorg (bebê único, gemelar e extensão), aprovado = false.
--   4. Auxiliares internos (taxa, conta da ficha, máscara de CPF).
--   5. Formulário: as funções públicas do P30 vão para privado e ganham
--      invólucros em public com a mesma assinatura; com contrato.ficha, o
--      abrir devolve os pacotes e o enviar valida e grava a escolha.
--   6. api.gerar_link_ficha_pedido, api.pedido_venda, api.revisar_pedido_venda,
--      api.aprovar_pedido_venda, api.pedido_cobranca, api.pedido_registrar_link.
--   7. Cobrança antes da assinatura e venda realizada só com os dois fatos
--      (cobranca_gerar, cobranca_confirmar, venda_realizada).
--   8. contrato_etapa (aguardando_aprovacao) e dados_para_contrato (campos
--      novos, recusa sem aprovação).
--   9. Execute e trava.
--
-- Nada de dado real: o modelo de contrato traz só cláusulas, com variáveis no
-- lugar de nome, CPF e endereço. CPF e RG do representante da Kraamzorg ficam
-- fora do repositório (parametro.contrato_kraamzorg, preenchido à mão em
-- homologação).
-- =============================================================================


-- =============================================================================
-- 1. Colunas
-- =============================================================================

-- Texto com check, não enum: são atributos do contrato e da pessoa, não estados
-- de máquina (os enums novos não entram em public, ver teste 004).
alter table public.contrato
  add column modelo text check (modelo in ('padrao', 'gemelar', 'extensao')),
  add column forma_pagamento text check (forma_pagamento in ('pix', 'cartao')),
  add column condicoes_especiais text check (pg_catalog.char_length(condicoes_especiais) <= 2000),
  add column ficha boolean not null default false,
  add column aprovado_em timestamptz,
  add column aprovado_por uuid references public.perfil(id);
comment on column public.contrato.modelo is '[ficha] Modelo de contrato: padrao (bebê único), gemelar ou extensao. Nulo = deduzido de pacote.gemelar.';
comment on column public.contrato.forma_pagamento is '[ficha] pix (à vista, com o desconto de parametro.ficha_pedido) ou cartao (em até pacote_versao.parcelas_max_sem_juros, sem juros).';
comment on column public.contrato.condicoes_especiais is '[ficha] Condição combinada caso a caso pelo comercial, impressa no contrato. Até 2000 caracteres. Auditada como sensível.';
comment on column public.contrato.ficha is '[ficha] Verdadeiro quando o contrato nasceu da ficha de pedido: a família escolhe pacote e forma no formulário seguro e o comercial aprova antes do contrato sair.';
comment on column public.contrato.aprovado_em is '[ficha] Aprovação do pedido pelo comercial (api.aprovar_pedido_venda). Qualquer revisão apaga.';

create index on public.contrato (aprovado_por);

alter table public.pessoa_dados_contrato
  add column estado_civil text check (estado_civil in ('solteira', 'casada', 'uniao_estavel', 'divorciada', 'separada', 'viuva')),
  add column profissao text check (pg_catalog.char_length(profissao) between 2 and 120);
comment on column public.pessoa_dados_contrato.estado_civil is '[ficha] Qualificação da contratante no contrato.';
comment on column public.pessoa_dados_contrato.profissao is '[ficha] Qualificação da contratante no contrato.';

insert into privado.auditoria_coluna_sensivel (entidade, coluna, fonte) values
  ('pessoa_dados_contrato', 'estado_civil', 'prd_13'),
  ('pessoa_dados_contrato', 'profissao', 'prd_13'),
  ('contrato', 'condicoes_especiais', 'prd_13')
on conflict do nothing;


-- =============================================================================
-- 2. Transições: pedido de venda direto do P1 (cartão-presente e família que
--    decide sem sessão pulam qualificação e proposta). Manuais, comercial.
-- =============================================================================

insert into privado.transicao_permitida (maquina, de, para, automatica, papel_minimo) values
  ('p2', 'novo',                   'ganho', false, 'comercial'),
  ('p2', 'em_conversa_ia',         'ganho', false, 'comercial'),
  ('p2', 'qualificado',            'ganho', false, 'comercial'),
  ('p2', 'sessao_venda_agendada',  'ganho', false, 'comercial'),
  ('p2', 'sessao_venda_realizada', 'ganho', false, 'comercial'),
  ('p2', 'nutricao',               'ganho', false, 'comercial')
on conflict do nothing;


-- =============================================================================
-- 3. Parâmetros
-- =============================================================================

insert into public.parametro (chave, valor, descricao) values
  ('ficha_pedido', '{"pix_desconto_pct": 5}',
   'Ficha de pedido de venda: desconto do Pix à vista, em percentual sobre o pacote (decisão de 27/10/2026). O cartão vai em até pacote_versao.parcelas_max_sem_juros, sem juros para a família.')
on conflict (chave) do nothing;

-- Modelo adaptado dos três contratos da Kraamzorg (pasta Contratos do Drive,
-- 21/10/2026): o mesmo texto, com o gemelar no plural ("recém-nascidos",
-- "bebês") e a extensão trocando o objeto da cláusula quinta, sem teleconsulta.
-- Títulos sem travessão. Valor, dias e horas vêm do contrato. aprovado = false
-- até o Leonardo ler um PDF gerado.
insert into public.parametro (chave, valor, descricao) values
  ('contrato_modelo', $modelo${
  "versao": "Kraamzorg 2026-10 (adaptado)",
  "aprovado": false,
  "titulo": "Contrato de prestação de serviços de assistência domiciliar pós-natal",
  "aviso_rascunho": "Modelo adaptado dos contratos da Kraamzorg, ainda sem a leitura final da diretoria.",
  "profissional": "enfermeira neonatal ou obstétrica",
  "partes": {"contratada": "CONTRATADA", "contratante": "CONTRATANTE", "pagador": "PAGADOR(A)", "testemunha": "TESTEMUNHA"},
  "preambulo": "Pelo presente instrumento particular, as partes acima qualificadas resolvem celebrar o presente Contrato de Prestação de Serviços de Assistência Domiciliar Pós-Natal, que se regerá pelas cláusulas e condições a seguir.",
  "frentes": [],
  "valores": {
    "pacote": "Valor do pacote",
    "desconto": "Desconto",
    "taxa": "Taxa de deslocamento",
    "total": "Total",
    "forma": "Forma de pagamento",
    "forma_uma_vez": "À vista, pelo link de pagamento, na data da assinatura.",
    "forma_parcelada": "Em até {parcelas} vezes sem juros, pelo link de pagamento, na data da assinatura.",
    "forma_pix": "Pix à vista, pelo link de pagamento, na data da assinatura.",
    "forma_cartao": "Cartão de crédito em até {parcelas} vezes sem juros, pelo link de pagamento, na data da assinatura."
  },
  "clausulas": [
    {
      "titulo": "Cláusula primeira. Objeto",
      "texto": "O presente contrato tem por objeto a prestação de serviços de assistência domiciliar pós-natal, a serem realizados pela CONTRATADA por meio de {profissional} devidamente capacitada, por ela indicada, no domicílio da CONTRATANTE, nos primeiros dias subsequentes ao parto, conforme protocolo previamente contratado (vide Anexo I).",
      "paragrafos": [
        {"texto": "Parágrafo primeiro. Os serviços compreendem, de forma não exaustiva, a realização de cuidados assistenciais à CONTRATANTE e ao recém-nascido, incluindo o monitoramento de sinais vitais básicos, apoio e orientação à amamentação e alimentação do bebê, instruções quanto aos cuidados gerais com o recém-nascido, auxílio na adaptação da rotina familiar ao período pós-parto e laserterapia na puérpera.", "modelos": ["padrao", "extensao"]},
        {"texto": "Parágrafo primeiro. Os serviços compreendem, de forma não exaustiva, a realização de cuidados assistenciais à CONTRATANTE e aos recém-nascidos, incluindo o monitoramento de sinais vitais básicos, apoio e orientação à amamentação e alimentação dos bebês, instruções quanto aos cuidados gerais com os recém-nascidos, auxílio na adaptação da rotina familiar ao período pós-parto e laserterapia na puérpera.", "modelos": ["gemelar"]},
        "Parágrafo segundo. Os serviços prestados não possuem natureza médica, não substituem a atuação de médicos, obstetras ou pediatras, e não incluem diagnósticos, prescrição de medicamentos ou procedimentos clínicos invasivos.",
        "Parágrafo terceiro. A atuação da CONTRATADA limita-se ao escopo assistencial e educativo, devendo a CONTRATANTE manter acompanhamento médico regular sempre que necessário, e sempre seguir as recomendações dos profissionais médicos que acompanham o seu desenvolvimento e gestação."
      ]
    },
    {
      "titulo": "Cláusula segunda. Execução dos serviços",
      "texto": "",
      "paragrafos": [
        {"texto": "Os serviços serão prestados por profissionais indicados pela CONTRATADA, devidamente capacitados, observando-se os protocolos assistenciais institucionais da Kraamzorg Brasil e protocolos internacionais de cuidados, padrões técnicos e boas práticas aplicáveis à assistência domiciliar pós-natal. A atuação das enfermeiras acontece de maneira integrada e complementar aos profissionais médicos que acompanham a mãe e o bebê, sem substituí-los.", "modelos": ["padrao", "extensao"]},
        {"texto": "Os serviços serão prestados por profissionais indicados pela CONTRATADA, devidamente capacitados, observando-se os protocolos assistenciais institucionais da Kraamzorg Brasil e protocolos internacionais de cuidados, padrões técnicos e boas práticas aplicáveis à assistência domiciliar pós-natal. A atuação das enfermeiras acontece de maneira integrada e complementar aos profissionais médicos que acompanham a mãe e os bebês, sem substituí-los.", "modelos": ["gemelar"]},
        "Parágrafo primeiro. A prestação dos serviços ocorrerá exclusivamente no domicílio da CONTRATANTE, pelo período previamente contratado, conforme cronograma e carga horária definidos no ato da contratação.",
        "Parágrafo segundo. A CONTRATADA poderá, em circunstâncias excepcionais, e mediante justificativa e aviso prévio, substituir o profissional designado, garantindo a continuidade e a qualidade do atendimento, sem prejuízo à CONTRATANTE, sendo que prioritariamente, os atendimentos serão realizados durante todo o período do contrato pela mesma profissional."
      ]
    },
    {
      "titulo": "Cláusula terceira. Obrigações da CONTRATADA, prestadora de serviços",
      "texto": "Constituem obrigações da CONTRATADA:",
      "itens": [
        "Prestar os serviços com zelo, ética, diligência e observância às boas práticas assistenciais;",
        "Disponibilizar profissionais capacitados e orientados quanto aos protocolos de atendimento;",
        "Zelar pela postura profissional, respeito, discrição e conduta adequada no ambiente domiciliar;",
        "Prestar esclarecimentos à CONTRATANTE sobre os serviços realizados, sempre que solicitado;",
        "Manter sigilo absoluto sobre todas as informações pessoais, familiares e de saúde da CONTRATANTE;",
        "Cumprir integralmente a legislação aplicável, inclusive o Código de Defesa do Consumidor e a LGPD."
      ]
    },
    {
      "titulo": "Cláusula quarta. Obrigações da CONTRATANTE",
      "texto": "Constituem obrigações da CONTRATANTE, no âmbito do presente contrato:",
      "itens": [
        {"texto": "Fornecer informações verdadeiras e relevantes sobre sua condição de saúde e do recém-nascido, devendo notificar à empresa CONTRATADA no dia do nascimento do bebê, inclusive com a provável data de alta, para que o início da prestação de serviços ocorra no dia subsequente ao da alta hospitalar;", "modelos": ["padrao", "extensao"]},
        {"texto": "Fornecer informações verdadeiras e relevantes sobre sua condição de saúde e dos recém-nascidos, devendo notificar à empresa CONTRATADA no dia do nascimento dos bebês, inclusive com a provável data de alta, para que o início da prestação de serviços ocorra no dia subsequente ao da alta hospitalar;", "modelos": ["gemelar"]},
        "Permitir o acesso do profissional ao domicílio nos horários previamente acordados, conforme o protocolo do Anexo I;",
        "Respeitar as orientações assistenciais fornecidas pela CONTRATADA;",
        "Comunicar previamente qualquer intercorrência que possa impactar a execução dos serviços;",
        "Efetuar o pagamento do valor contratado, na forma e prazo ajustados."
      ],
      "paragrafos_finais": [
        "Parágrafo primeiro. A informação do nascimento por parte da CONTRATANTE no exato dia do nascimento é o ato que garante o início da prestação de serviços no primeiro dia subsequente ao da alta hospitalar, caso essa informação não seja enviada à CONTRATADA, esta não está obrigada e não será penalizada, caso não seja possível iniciar os serviços na data acordada."
      ]
    },
    {
      "titulo": "Cláusula quinta. Do valor e da forma de pagamento",
      "valores": true,
      "texto": "",
      "paragrafos": [
        {"texto": "Pelos serviços objeto deste contrato, a CONTRATANTE pagará à CONTRATADA o valor total de {total}, correspondente ao protocolo de {dias} dias consecutivos de atendimento, com atendimento diário de {horas_por_visita} horas, mais 1 teleconsulta de pré-natal, onde será realizado alinhamento de expectativas e elaboração de um plano de cuidados pós-parto para a família.", "modelos": ["padrao", "gemelar"]},
        {"texto": "Pelos serviços objeto deste contrato, a CONTRATANTE pagará à CONTRATADA o valor total de {total}, correspondente à extensão de mais {dias} dias consecutivos de atendimento, com atendimento diário de {horas_por_visita} horas.", "modelos": ["extensao"]},
        "Parágrafo primeiro. O pagamento será efetuado pela CONTRATANTE na data de assinatura do presente contrato, através de link de pagamento, valendo o recibo de pagamento como comprovante.",
        "Parágrafo segundo. Em caso de desistência por parte da CONTRATANTE após o início dos serviços, não haverá devolução dos valores já pagos, vez que a agenda das profissionais é reservada com antecedência, já em caso de desistência antes do início da prestação de serviços, serão restituídos à CONTRATANTE 50% do valor efetivamente pago.",
        {"texto": "Parágrafo terceiro. Condições especiais desta contratação: {condicoes_especiais}", "condicoes_especiais": true}
      ]
    },
    {
      "titulo": "Cláusula quinta. Do pagamento",
      "somente_presente": true,
      "texto": "O pagamento deste contrato é feito por {pagador}, que presenteia a CONTRATANTE. Os valores são tratados entre a CONTRATADA e quem paga e não constam neste documento.",
      "paragrafos": [
        "Parágrafo único. Em caso de desistência após o início dos serviços, não haverá devolução dos valores já pagos, vez que a agenda das profissionais é reservada com antecedência, já em caso de desistência antes do início da prestação de serviços, serão restituídos a quem pagou 50% do valor efetivamente pago."
      ]
    },
    {
      "titulo": "Cláusula sexta. Confidencialidade e proteção das informações",
      "texto": "As partes comprometem-se a respeitar integralmente a confidencialidade das informações trocadas, especialmente dados pessoais e dados sensíveis, nos termos da Lei nº 13.709/2018 (LGPD).",
      "paragrafos": [
        "Parágrafo primeiro. A CONTRATADA utilizará os dados da CONTRATANTE exclusivamente para a execução dos serviços contratados.",
        "Parágrafo segundo. É vedada qualquer divulgação de informações ou imagens da CONTRATANTE sem autorização expressa e específica."
      ]
    },
    {
      "titulo": "Cláusula sétima. Da responsabilidade",
      "texto": "A CONTRATADA responde pela adequada prestação dos serviços nos limites do objeto contratual, não se responsabilizando por:",
      "itens": [
        "intercorrências decorrentes de omissão de informações relevantes pela CONTRATANTE;",
        "descumprimento de orientações assistenciais;",
        "eventos decorrentes de condições clínicas que demandem intervenção médica especializada."
      ],
      "paragrafos_finais": [
        "Fica eleito o Foro da Comarca de São Paulo/SP, com renúncia expressa a qualquer outro, por mais privilegiado que seja, para dirimir quaisquer dúvidas, controvérsias ou litígios oriundos deste contrato, inclusive aqueles decorrentes de sua interpretação, execução, inadimplemento, rescisão ou validade."
      ]
    },
    {
      "titulo": "Anexo I. Protocolo de serviços",
      "texto": "",
      "grupos": [
        {"titulo": "Para a mãe", "itens": ["exame das mamas e consultoria de amamentação;", "recuperação física e cuidados pós-parto;", "acompanhamento da involução uterina;", "avaliação da cicatrização e dos sangramentos;", "bem-estar emocional e escuta;", "apoio para redução de inseguranças e sobrecarga;", "esclarecimento das dúvidas do dia a dia."]},
        {"titulo": "Para o bebê", "itens": ["acompanhamento do peso, sinais vitais e curva de adaptação;", "observação de icterícia, hidratação e eliminações;", "higiene e curativo do umbigo;", "apoio no banho diário;", "identificação precoce de sinais de alerta;", "orientação sobre o choro e as necessidades do bebê;", "orientação sobre rotina de sono e alimentação."]},
        {"titulo": "Para a amamentação", "itens": ["laserterapia mamilar, se houver indicação;", "acompanhamento da pega e da posição;", "ajustes práticos para o conforto da mãe e do bebê;", "apoio respeitoso e estímulo à continuidade do aleitamento."]},
        {"titulo": "Para a família", "itens": ["orientação ao pai e à rede de apoio;", "alinhamento de expectativas, papéis e funções;", "inclusão do acompanhante nos cuidados;", "redução de informações conflitantes;", "organização da rotina doméstica;", "educação prática baseada em evidências."]}
      ]
    }
  ],
  "assinaturas": "Por estarem justas e acordadas, as partes assinam este instrumento por meio da plataforma de assinatura eletrônica Autentique, com a testemunha indicada pela CONTRATANTE, quando houver."
}$modelo$::jsonb,
   'Modelo do contrato (P31; ficha de pedido 0051): adaptado dos modelos bebê único, gemelar e extensão da Kraamzorg. Parágrafos e itens podem ter "modelos" (padrao, gemelar, extensao) e "condicoes_especiais". aprovado = false até a leitura do Leonardo [confirmar: Leonardo].')
on conflict (chave) do update set valor = excluded.valor, descricao = excluded.descricao;


-- =============================================================================
-- 4. Auxiliares internos (sem grant)
-- =============================================================================

-- Taxa de deslocamento da cidade para um pacote de N dias. Usa
-- privado.taxa_deslocamento(cidade, dias) quando existe (taxa proporcional da
-- frente de ajustes, 0050); sem ela, a taxa cheia da cidade.
create function privado.ficha_taxa(p_cidade_id uuid, p_dias integer) returns integer
  language plpgsql
  stable
  set search_path = ''
  as $$
declare
  v_taxa integer;
begin
  if p_cidade_id is null then
    return 0;
  end if;
  if pg_catalog.to_regprocedure('privado.taxa_deslocamento(uuid,integer)') is not null then
    execute 'select privado.taxa_deslocamento($1, $2)' into v_taxa using p_cidade_id, p_dias;
    return coalesce(v_taxa, 0);
  end if;
  select c.taxa_deslocamento_centavos into v_taxa from public.cidade c where c.id = p_cidade_id;
  return coalesce(v_taxa, 0);
end;
$$;
comment on function privado.ficha_taxa(uuid, integer) is '[ficha] Taxa de deslocamento em centavos para a cidade e os dias do pacote: privado.taxa_deslocamento (proporcional, 0050) quando existe, senão cidade.taxa_deslocamento_centavos. Sem grant.';

-- Desconto e parcelas que a forma de pagamento dá a um pacote.
create function privado.ficha_condicao(p_valor integer, p_forma text, p_parcelas_max integer) returns jsonb
  language sql
  stable
  set search_path = ''
  as $$
  select pg_catalog.jsonb_build_object(
    'desconto_centavos', case when p_forma = 'pix'
      then pg_catalog.round(coalesce(p_valor, 0) * coalesce(privado.venda_numero('ficha_pedido', 'pix_desconto_pct'), 0) / 100.0)::integer
      else 0 end,
    'parcelas', case when p_forma = 'pix' then 1 else greatest(coalesce(p_parcelas_max, 1), 1) end)
$$;
comment on function privado.ficha_condicao(integer, text, integer) is '[ficha] Pix: desconto de parametro.ficha_pedido.pix_desconto_pct sobre o pacote (arredondado ao centavo), uma parcela. Cartão: sem desconto, até parcelas_max_sem_juros. Espelhada em src/modules/crm/pedido/calculo.ts. Sem grant.';

create function privado.cpf_mascarado(p_cpf text) returns text
  language sql
  immutable
  set search_path = ''
  as $$
  select case when pg_catalog.length(coalesce(p_cpf, '')) = 11
              then '***.' || pg_catalog.substr(p_cpf, 4, 3) || '.' || pg_catalog.substr(p_cpf, 7, 3) || '-**'
         end
$$;
comment on function privado.cpf_mascarado(text) is '[ficha] CPF com os três primeiros e os dois últimos dígitos escondidos ("***.456.789-**"). Sem grant.';

create function privado.ficha_pacotes(p_cidade_id uuid) returns jsonb
  language sql
  stable
  set search_path = ''
  as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'pacote_versao_id', pv.id, 'pacote_id', pa.id, 'nome', pa.nome, 'linha', pa.linha,
           'dias', pa.dias, 'gemelar', pa.gemelar, 'horas_por_visita', pv.horas_por_visita,
           'valor_centavos', pv.valor_centavos, 'parcelas_max_sem_juros', pv.parcelas_max_sem_juros,
           'destaque', pv.destaque, 'taxa_centavos', privado.ficha_taxa(p_cidade_id, pa.dias))
         order by pa.ordem, pa.nome), '[]'::jsonb)
  from public.pacote pa
  join public.pacote_versao pv on pv.pacote_id = pa.id
  where pa.ativo
    and pv.vigencia_inicio <= (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
    and (pv.vigencia_fim is null or pv.vigencia_fim >= (pg_catalog.now() at time zone 'America/Sao_Paulo')::date)
$$;
comment on function privado.ficha_pacotes(uuid) is '[ficha] Pacotes vigentes hoje, com valor, parcelas máximas e a taxa de deslocamento da cidade para os dias de cada um. Sem grant.';

-- Pacote vigente hoje (nulo se não está).
create function privado.ficha_pacote_vigente(p_pacote_versao_id uuid) returns public.pacote_versao
  language sql
  stable
  set search_path = ''
  as $$
  select pv.*
  from public.pacote_versao pv
  join public.pacote pa on pa.id = pv.pacote_id
  where pv.id = p_pacote_versao_id and pa.ativo
    and pv.vigencia_inicio <= (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
    and (pv.vigencia_fim is null or pv.vigencia_fim >= (pg_catalog.now() at time zone 'America/Sao_Paulo')::date)
$$;
comment on function privado.ficha_pacote_vigente(uuid) is '[ficha] A versão do pacote, se vigente hoje e de pacote ativo. Sem grant.';

-- Recalcula pacote, valor, taxa, desconto, parcelas, modelo e forma do contrato.
create function privado.ficha_aplicar(p_contrato_id uuid, p_pacote_versao_id uuid, p_forma text) returns public.contrato
  language plpgsql
  volatile
  set search_path = ''
  as $$
declare
  v_k    public.contrato;
  v_pv   public.pacote_versao;
  v_pa   public.pacote;
  v_f    public.familia;
  v_cond jsonb;
begin
  select k.* into v_k from public.contrato k where k.id = p_contrato_id for update;
  v_pv := privado.ficha_pacote_vigente(p_pacote_versao_id);
  if v_pv.id is null then
    perform privado.venda_recusar('pacote_fora_de_vigencia');
  end if;
  select pa.* into v_pa from public.pacote pa where pa.id = v_pv.pacote_id;
  select f.* into v_f from public.familia f where f.id = v_k.familia_id;
  v_cond := privado.ficha_condicao(v_pv.valor_centavos, p_forma, v_pv.parcelas_max_sem_juros);

  update public.contrato k
     set pacote_versao_id = v_pv.id,
         valor_centavos = v_pv.valor_centavos,
         taxa_deslocamento_centavos = privado.ficha_taxa(v_f.cidade_id, v_pa.dias),
         desconto_centavos = (v_cond ->> 'desconto_centavos')::integer,
         parcelas = (v_cond ->> 'parcelas')::integer,
         forma_pagamento = p_forma,
         modelo = case when k.modelo = 'extensao' then 'extensao'
                       when v_pa.gemelar then 'gemelar' else 'padrao' end,
         aprovado_em = null,
         aprovado_por = null
   where k.id = v_k.id
  returning * into v_k;

  update public.oportunidade o
     set plano_interesse_pacote_id = v_pa.id,
         pagamento_preferido = case when p_forma = 'pix' then 'pix'
                                    else 'cartao_' || (v_cond ->> 'parcelas') || 'x' end
   where o.id = (privado.venda_oportunidade(v_k.familia_id)).id;
  return v_k;
end;
$$;
comment on function privado.ficha_aplicar(uuid, uuid, text) is '[ficha] Grava no contrato o pacote vigente e a forma escolhidos: valor, taxa da cidade para os dias do pacote, desconto e parcelas da forma, modelo pelo pacote (extensão continua extensão); apaga a aprovação; espelha pacote e forma na oportunidade. Sem grant.';


-- =============================================================================
-- 5. Formulário seguro com a ficha
--
-- As duas funções públicas do P30 vão para privado sem trocar de nome (o
-- plpgsql qualifica os parâmetros pelo nome da função) e ganham invólucros
-- em public com a mesma assinatura. Sem contrato.ficha, o comportamento é o
-- de antes.
-- =============================================================================

alter function public.formulario_contrato_abrir(text, text) set schema privado;
alter function public.formulario_contrato_enviar(text, jsonb, text) set schema privado;
revoke execute on function privado.formulario_contrato_abrir(text, text)         from public, anon, authenticated, service_role;
revoke execute on function privado.formulario_contrato_enviar(text, jsonb, text) from public, anon, authenticated, service_role;

-- Contrato do token (só se válido e aguardando dados).
create function privado.ficha_do_token(p_token text) returns public.contrato
  language sql
  stable
  set search_path = ''
  as $$
  select k.* from public.contrato k
  where p_token is not null
    and pg_catalog.length(p_token) between 20 and 100
    and k.formulario_token_hash = privado.formulario_hash(p_token)
    and k.formulario_expira_em > pg_catalog.now()
    and k.status = 'aguardando_dados'
$$;
comment on function privado.ficha_do_token(text) is '[ficha] Contrato do token do formulário, se válido. Sem grant.';

create function public.formulario_contrato_abrir(token text, origem text default null) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_r jsonb := privado.formulario_contrato_abrir(formulario_contrato_abrir.token, formulario_contrato_abrir.origem);
  v_k public.contrato;
  v_f public.familia;
begin
  if v_r ->> 'situacao' is distinct from 'valido' then
    return v_r;
  end if;
  v_k := privado.ficha_do_token(formulario_contrato_abrir.token);
  if v_k.id is null or not v_k.ficha then
    return v_r;
  end if;
  select f.* into v_f from public.familia f where f.id = v_k.familia_id;
  return v_r || pg_catalog.jsonb_build_object('ficha', pg_catalog.jsonb_build_object(
    'pacotes', privado.ficha_pacotes(v_f.cidade_id),
    'pix_desconto_pct', privado.venda_numero('ficha_pedido', 'pix_desconto_pct'),
    'pacote_versao_id', v_k.pacote_versao_id,
    'forma_pagamento', v_k.forma_pagamento,
    'gemelar', v_f.gemelar,
    'dpp', v_f.dpp));
end;
$$;
comment on function public.formulario_contrato_abrir(text, text) is '[P30 item 2; ficha 0051] Invólucro de privado.formulario_contrato_abrir: mesma resposta e, quando o contrato nasceu da ficha de pedido, a chave ficha com os pacotes vigentes (valor, parcelas máximas, taxa da cidade), o desconto do Pix, a escolha atual e a DPP. Só service_role.';

create function public.formulario_contrato_enviar(token text, dados jsonb, origem text default null) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_k      public.contrato;
  v_x      jsonb := formulario_contrato_enviar.dados -> 'ficha';
  v_erros  jsonb := '{}'::jsonb;
  v_hoje   date := (pg_catalog.now() at time zone 'America/Sao_Paulo')::date;
  v_dpp    date;
  v_prof   text;
  v_r      jsonb;
  v_origem text;
begin
  select k.* into v_k from public.contrato k
  where k.id = (privado.ficha_do_token(formulario_contrato_enviar.token)).id
  for update;
  if v_k.id is null or not v_k.ficha then
    return privado.formulario_contrato_enviar(formulario_contrato_enviar.token, formulario_contrato_enviar.dados,
                                              formulario_contrato_enviar.origem);
  end if;
  -- freio: mesma resposta de link inválido da base, antes de validar a ficha
  if exists (select 1 from public.familia f
             where f.id = v_k.familia_id and f.estado_sensivel in ('bloqueio_total', 'encerrado_sensivel')) then
    return pg_catalog.jsonb_build_object('situacao', 'invalido');
  end if;
  v_origem := privado.formulario_origem(formulario_contrato_enviar.origem);
  if privado.formulario_limite(v_origem, v_k.id) then
    return privado.formulario_contrato_enviar(formulario_contrato_enviar.token, formulario_contrato_enviar.dados,
                                              formulario_contrato_enviar.origem);
  end if;

  -- a parte da ficha, validada antes: a base consome o token
  if pg_catalog.jsonb_typeof(v_x) is distinct from 'object' then
    v_erros := v_erros || '{"ficha":"obrigatorio"}';
  else
    if coalesce(v_x ->> 'estado_civil', '') not in ('solteira', 'casada', 'uniao_estavel', 'divorciada', 'separada', 'viuva') then
      v_erros := v_erros || '{"ficha.estado_civil":"invalido"}';
    end if;
    v_prof := pg_catalog.btrim(coalesce(v_x ->> 'profissao', ''));
    if pg_catalog.length(v_prof) not between 2 and 120 then
      v_erros := v_erros || '{"ficha.profissao":"invalido"}';
    end if;
    begin
      v_dpp := (v_x ->> 'dpp')::date;
    exception when others then
      v_dpp := null;
    end;
    if v_dpp is null or v_dpp < v_hoje - 60 or v_dpp > v_hoje + 300 then
      v_erros := v_erros || '{"ficha.dpp":"invalido"}';
    end if;
    begin
      if (privado.ficha_pacote_vigente((v_x ->> 'pacote_versao_id')::uuid)).id is null then
        v_erros := v_erros || '{"ficha.pacote_versao_id":"invalido"}';
      end if;
    exception when others then
      v_erros := v_erros || '{"ficha.pacote_versao_id":"invalido"}';
    end;
    if coalesce(v_x ->> 'forma_pagamento', '') not in ('pix', 'cartao') then
      v_erros := v_erros || '{"ficha.forma_pagamento":"invalido"}';
    end if;
  end if;
  if v_erros <> '{}'::jsonb then
    insert into privado.formulario_tentativa (origem_hmac, contrato_id, motivo)
    values (v_origem, v_k.id, 'dados_invalidos');
    return pg_catalog.jsonb_build_object('situacao', 'corrigir', 'erros', v_erros);
  end if;

  v_r := privado.formulario_contrato_enviar(formulario_contrato_enviar.token, formulario_contrato_enviar.dados,
                                            formulario_contrato_enviar.origem);
  if v_r ->> 'situacao' is distinct from 'recebido' then
    return v_r;
  end if;

  update public.pessoa_dados_contrato d
     set estado_civil = v_x ->> 'estado_civil', profissao = v_prof
   where d.pessoa_id = v_k.contratante_pessoa_id;
  update public.familia f set dpp = v_dpp where f.id = v_k.familia_id;
  perform privado.ficha_aplicar(v_k.id, (v_x ->> 'pacote_versao_id')::uuid, v_x ->> 'forma_pagamento');

  -- o aviso da base aponta para a proposta; o pedido mora em outra tela
  update public.notificacao n
     set link = '/familias/' || v_k.familia_id::text || '/pedido'
   where n.link = '/familias/' || v_k.familia_id::text || '/proposta'
     and n.criado_em = pg_catalog.now();

  perform privado.venda_log('ficha_pedido_recebida', 'contrato', v_k.id::text, null,
    pg_catalog.jsonb_build_object('pacote_versao_id', v_x ->> 'pacote_versao_id',
                                  'forma_pagamento', v_x ->> 'forma_pagamento'));
  return v_r;
end;
$$;
comment on function public.formulario_contrato_enviar(text, jsonb, text) is '[P30 item 2; ficha 0051] Invólucro de privado.formulario_contrato_enviar. Quando o contrato nasceu da ficha, valida antes dados.ficha (estado civil, profissão, DPP de hoje menos 60 a hoje mais 300 dias, pacote vigente, forma pix ou cartao), chama a base e, recebido, grava estado civil e profissão, a DPP da família e recalcula o contrato (privado.ficha_aplicar). Só service_role.';


-- =============================================================================
-- 6. Pedido de venda (api)
-- =============================================================================

create function api.gerar_link_ficha_pedido(
  oportunidade_id   uuid,
  para_quem         text default 'propria',
  pagador_pessoa_id uuid default null,
  pagador_nome      text default null,
  gestante_nome     text default null
) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_uid      uuid := auth.uid();
  v_o        public.oportunidade;
  v_f        public.familia;
  v_k        public.contrato;
  v_g        public.pessoa;
  v_pag      uuid;
  v_pv       public.pacote_versao;
  v_pa       public.pacote;
  v_template text;
  v_nome_pag text := privado.campo_livre(gerar_link_ficha_pedido.pagador_nome);
  v_nome_g   text := privado.campo_livre(gerar_link_ficha_pedido.gestante_nome);
  v_r        jsonb;
begin
  perform privado.autorizar(array['comercial', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  select o.* into v_o from public.oportunidade o where o.id = gerar_link_ficha_pedido.oportunidade_id for update;
  if not found then
    perform privado.venda_recusar('oportunidade_inexistente');
  end if;
  if not ((v_o.estagio_p2 is null and v_o.estagio_p1 in ('novo', 'em_conversa_ia', 'qualificado', 'sessao_venda_agendada',
                                                           'sessao_venda_realizada', 'nutricao'))
          or v_o.estagio_p2 in ('proposta_enviada', 'em_negociacao', 'ganho')) then
    perform privado.venda_recusar('estagio_nao_permite_pedido', coalesce(v_o.estagio_p2::text, v_o.estagio_p1::text));
  end if;

  select f.* into v_f from public.familia f where f.id = v_o.familia_id;
  if v_f.nao_contatar or not privado.freio_permite('operacional', v_f.estado_sensivel) then
    perform privado.venda_recusar('familia_em_estado_sensivel');
  end if;
  if gerar_link_ficha_pedido.para_quem is null or gerar_link_ficha_pedido.para_quem not in ('propria', 'presente', 'outro') then
    perform privado.venda_recusar('para_quem_invalido');
  end if;

  -- gestante: a da família, ou criada aqui com o nome que o comercial deu
  v_g := privado.venda_gestante(v_f.id);
  if v_g.id is null then
    if v_nome_g is null then
      perform privado.venda_recusar('sem_gestante');
    end if;
    insert into public.pessoa (familia_id, papel, nome, contato_principal, criado_por)
    values (v_f.id, 'mae', v_nome_g,
            not exists (select 1 from public.pessoa p where p.familia_id = v_f.id and p.contato_principal), v_uid)
    returning * into v_g;
  end if;

  if gerar_link_ficha_pedido.para_quem = 'presente' then
    if gerar_link_ficha_pedido.pagador_pessoa_id is not null then
      if not exists (select 1 from public.pessoa p
                     where p.id = gerar_link_ficha_pedido.pagador_pessoa_id and p.familia_id = v_f.id) then
        perform privado.venda_recusar('pagador_invalido');
      end if;
      if gerar_link_ficha_pedido.pagador_pessoa_id = v_g.id then
        perform privado.venda_recusar('pagador_igual_gestante');
      end if;
      v_pag := gerar_link_ficha_pedido.pagador_pessoa_id;
    elsif v_nome_pag is not null then
      insert into public.pessoa (familia_id, papel, nome, criado_por)
      values (v_f.id, 'presenteador', v_nome_pag, v_uid)
      returning id into v_pag;
    else
      perform privado.venda_recusar('presente_sem_pagador');
    end if;
  end if;

  if exists (select 1 from public.contrato k
             where k.familia_id = v_f.id and k.status not in ('rascunho', 'aguardando_dados', 'cancelado', 'distrato')) then
    perform privado.venda_recusar('pedido_ja_em_andamento');
  end if;

  -- a ficha substitui a condição da proposta: o desconto passa a morar no
  -- contrato e o comercial confere na revisão
  update public.oportunidade o
     set para_quem = gerar_link_ficha_pedido.para_quem,
         pagador_pessoa_id = v_pag,
         condicao_id = null,
         desconto_pct = 0,
         desconto_motivo = null,
         desconto_aprovado_por = null
   where o.id = v_o.id;

  select k.* into v_k from public.contrato k
  where k.familia_id = v_f.id and k.status in ('rascunho', 'aguardando_dados')
  order by k.criado_em desc, k.id limit 1
  for update;

  if v_k.id is null then
    -- pacote provisório: o de interesse ou o primeiro ativo do mesmo tipo
    select pv.* into v_pv from public.pacote_versao pv
    join public.pacote pa on pa.id = pv.pacote_id
    where pv.id = (select pv2.id from public.pacote_versao pv2
                   join public.pacote pa2 on pa2.id = pv2.pacote_id
                   where (privado.ficha_pacote_vigente(pv2.id)).id is not null
                     and (pa2.id = v_o.plano_interesse_pacote_id or pa2.gemelar = coalesce(v_f.gemelar, false))
                   order by (pa2.id = v_o.plano_interesse_pacote_id) desc nulls last, pa2.ordem, pa2.nome
                   limit 1);
    if v_pv.id is null then
      perform privado.venda_recusar('sem_pacote_vigente');
    end if;
    select pa.* into v_pa from public.pacote pa where pa.id = v_pv.pacote_id;
    v_template := privado.venda_parametro('contrato_template_versao') #>> '{}';
    if v_template is null then
      perform privado.venda_recusar('template_sem_versao');
    end if;
    insert into public.contrato (familia_id, pacote_versao_id, contratante_pessoa_id, pagador_pessoa_id, testemunha_pessoa_id,
                                 valor_centavos, taxa_deslocamento_centavos, desconto_centavos, parcelas, template_versao,
                                 status, ficha, modelo, criado_por)
    values (v_f.id, v_pv.id, v_g.id, v_pag,
            (select p.id from public.pessoa p where p.familia_id = v_f.id and p.papel = 'parceiro' order by p.criado_em, p.id limit 1),
            v_pv.valor_centavos, privado.ficha_taxa(v_f.cidade_id, v_pa.dias), 0, 1, v_template,
            'rascunho', true, case when v_pa.gemelar then 'gemelar' else 'padrao' end, v_uid)
    returning * into v_k;
  else
    update public.contrato k
       set ficha = true,
           contratante_pessoa_id = v_g.id,
           pagador_pessoa_id = v_pag,
           aprovado_em = null,
           aprovado_por = null
     where k.id = v_k.id;
  end if;

  -- P1 aberto: o pedido leva direto a ganho (pedido de venda)
  if v_o.estagio_p2 is null then
    perform privado.transicionar('p2', v_o.id, 'ganho', 'Pedido de venda: link da ficha gerado');
  end if;

  v_r := api.gerar_link_formulario_contrato(v_o.id);

  perform privado.venda_evento(v_f.id, 'pedido', 'Link da ficha de pedido gerado',
    pg_catalog.jsonb_build_object('contrato_id', v_k.id, 'para_quem', gerar_link_ficha_pedido.para_quem));
  perform privado.venda_log('ficha_pedido_link', 'contrato', v_k.id::text, null,
    pg_catalog.jsonb_build_object('oportunidade_id', v_o.id, 'para_quem', gerar_link_ficha_pedido.para_quem,
                                  'presente', v_pag is not null));
  return v_r;
end;
$$;
comment on function api.gerar_link_ficha_pedido(uuid, text, uuid, text, text) is '[ficha] Link da ficha de pedido de venda: aceita P1 aberto (vai direto para o P2 ganho, pedido de venda) ou P2 proposta_enviada, em_negociacao e ganho. Cria a gestante (gestante_nome) se a família não tem, o presenteador no presente, e o contrato com ficha = true (pacote provisório: o de interesse ou o primeiro vigente do mesmo tipo); a condição da proposta sai da oportunidade. Termina em api.gerar_link_formulario_contrato (token de uso único, tarefa, texto formulario_contrato). Comercial ou diretoria, AAL2.';

create function api.pedido_venda(familia_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_f      public.familia;
  v_o      public.oportunidade;
  v_k      public.contrato;
  v_g      public.pessoa;
  v_gd     public.pessoa_dados_contrato;
  v_p      public.pessoa;
  v_c      public.cobranca;
  v_ficha  jsonb;
  v_cidade jsonb;
begin
  perform privado.autorizar(array['comercial', 'diretoria']::public.papel_usuario[], true);

  select f.* into v_f from public.familia f where f.id = pedido_venda.familia_id;
  if not found then
    perform privado.venda_recusar('familia_inexistente');
  end if;
  v_o := privado.venda_oportunidade(v_f.id);
  v_k := privado.contrato_vivo(v_f.id);

  select pg_catalog.jsonb_build_object('nome', c.nome, 'uf', c.uf, 'taxa_centavos', c.taxa_deslocamento_centavos)
    into v_cidade from public.cidade c where c.id = v_f.cidade_id;

  if v_k.id is not null and privado.contrato_formulario_recebido(v_k) then
    select p.* into v_g from public.pessoa p where p.id = v_k.contratante_pessoa_id;
    select d.* into v_gd from public.pessoa_dados_contrato d where d.pessoa_id = v_g.id;
    select p.* into v_p from public.pessoa p where p.id = v_k.pagador_pessoa_id;
    perform privado.registrar_leitura('pessoa_dados_contrato', v_g.id::text,
      pg_catalog.jsonb_build_object('funcao', 'api.pedido_venda', 'completo', false));
    v_ficha := pg_catalog.jsonb_build_object(
      'recebida_em', v_k.formulario_expira_em,
      'contratante', pg_catalog.jsonb_build_object(
        'nome', v_g.nome,
        'email', privado.venda_email_mascarado(v_g.email),
        'cpf', privado.cpf_mascarado(v_gd.cpf),
        'estado_civil', v_gd.estado_civil,
        'profissao', v_gd.profissao,
        'cidade', v_gd.endereco_residencial ->> 'cidade',
        'uf', v_gd.endereco_residencial ->> 'uf'),
      'pagador', case when v_p.id is not null then pg_catalog.jsonb_build_object(
        'nome', v_p.nome, 'email', privado.venda_email_mascarado(v_p.email)) end);
  end if;

  if v_k.id is not null then
    select c.* into v_c from public.cobranca c
    where c.contrato_id = v_k.id and c.status in ('aberta', 'vencida', 'paga')
    order by c.parcela, c.criado_em limit 1;
  end if;

  return pg_catalog.jsonb_build_object(
    'familia', pg_catalog.jsonb_build_object(
      'id', v_f.id, 'nome', v_f.nome_exibicao, 'dpp', v_f.dpp, 'gemelar', v_f.gemelar,
      'estado_sensivel', v_f.estado_sensivel, 'nao_contatar', v_f.nao_contatar, 'cidade', v_cidade),
    'oportunidade', case when v_o.id is not null then pg_catalog.jsonb_build_object(
      'id', v_o.id, 'estagio_p1', v_o.estagio_p1, 'estagio_p2', v_o.estagio_p2, 'para_quem', v_o.para_quem) end,
    'pessoas', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', p.id, 'nome', p.nome, 'papel', p.papel)
             order by p.contato_principal desc, p.criado_em, p.id)
      from public.pessoa p where p.familia_id = v_f.id), '[]'::jsonb),
    'contrato', case when v_k.id is not null then pg_catalog.jsonb_build_object(
      'id', v_k.id,
      'status', v_k.status,
      'etapa', privado.contrato_etapa(v_k),
      'ficha', v_k.ficha,
      'modelo', v_k.modelo,
      'forma_pagamento', v_k.forma_pagamento,
      'condicoes_especiais', v_k.condicoes_especiais,
      'pacote_versao_id', v_k.pacote_versao_id,
      'conta', privado.venda_conta(v_k.valor_centavos, v_k.taxa_deslocamento_centavos, v_k.desconto_centavos, v_k.parcelas),
      'aprovado_em', v_k.aprovado_em,
      'aprovado_por_nome', privado.venda_nome_perfil(v_k.aprovado_por),
      'formulario', pg_catalog.jsonb_build_object(
        'situacao', privado.formulario_situacao(v_k.formulario_token_hash, v_k.formulario_expira_em),
        'expira_em', case when v_k.formulario_token_hash is not null then v_k.formulario_expira_em end),
      'pdf_gerado', v_k.pdf_path is not null,
      'enviado_em', v_k.enviado_em,
      'assinado_em', v_k.assinado_em) end,
    'ficha', v_ficha,
    'cobranca', case when v_c.id is not null then pg_catalog.jsonb_build_object(
      'id', v_c.id, 'status', v_c.status, 'valor_centavos', v_c.valor_centavos,
      'tem_link', v_c.link_pagamento is not null, 'pago_em', v_c.pago_em, 'metodo', v_c.capture_method) end,
    'pacotes', privado.ficha_pacotes(v_f.cidade_id),
    'pix_desconto_pct', privado.venda_numero('ficha_pedido', 'pix_desconto_pct'),
    'sensivel', v_f.estado_sensivel in ('bloqueio_total', 'encerrado_sensivel') or v_f.nao_contatar);
end;
$$;
comment on function api.pedido_venda(uuid) is '[ficha] Tela do pedido de venda: família, P1/P2, contrato (etapa, modelo, forma, condições, conta, aprovação, formulário), a ficha recebida (CPF e e-mail mascarados, estado civil, profissão; grava a leitura de pessoa_dados_contrato), a cobrança (status e link, sem a URL) e os pacotes vigentes. Comercial e diretoria, AAL2.';

create function api.revisar_pedido_venda(
  contrato_id                uuid,
  pacote_versao_id           uuid,
  forma_pagamento            text,
  modelo                     text,
  taxa_deslocamento_centavos integer,
  desconto_centavos          integer,
  condicoes_especiais        text,
  motivo                     text
) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_k      public.contrato;
  v_f      public.familia;
  v_pv     public.pacote_versao;
  v_cond   jsonb;
  v_motivo text := privado.campo_livre(revisar_pedido_venda.motivo);
  v_esp    text := nullif(pg_catalog.btrim(coalesce(revisar_pedido_venda.condicoes_especiais, '')), '');
  v_antes  jsonb;
begin
  perform privado.autorizar(array['comercial', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  select k.* into v_k from public.contrato k where k.id = revisar_pedido_venda.contrato_id for update;
  if not found then
    perform privado.venda_recusar('contrato_inexistente');
  end if;
  if v_k.status <> 'aguardando_dados' or not privado.contrato_formulario_recebido(v_k) then
    perform privado.venda_recusar('pedido_fora_de_revisao', v_k.status::text);
  end if;
  if exists (select 1 from public.cobranca c where c.contrato_id = v_k.id and c.status in ('aberta', 'vencida', 'paga')) then
    perform privado.venda_recusar('cobranca_ja_gerada');
  end if;
  select f.* into v_f from public.familia f where f.id = v_k.familia_id;
  if v_f.estado_sensivel in ('bloqueio_total', 'encerrado_sensivel') or v_f.nao_contatar then
    perform privado.venda_recusar('familia_em_estado_sensivel');
  end if;

  v_pv := privado.ficha_pacote_vigente(revisar_pedido_venda.pacote_versao_id);
  if v_pv.id is null then
    perform privado.venda_recusar('pacote_fora_de_vigencia');
  end if;
  if revisar_pedido_venda.forma_pagamento is null or revisar_pedido_venda.forma_pagamento not in ('pix', 'cartao') then
    perform privado.venda_recusar('forma_invalida');
  end if;
  if revisar_pedido_venda.modelo is null or revisar_pedido_venda.modelo not in ('padrao', 'gemelar', 'extensao') then
    perform privado.venda_recusar('modelo_invalido');
  end if;
  if revisar_pedido_venda.taxa_deslocamento_centavos is null or revisar_pedido_venda.taxa_deslocamento_centavos < 0 then
    perform privado.venda_recusar('taxa_invalida');
  end if;
  if revisar_pedido_venda.desconto_centavos is not null
     and (revisar_pedido_venda.desconto_centavos < 0 or revisar_pedido_venda.desconto_centavos > v_pv.valor_centavos) then
    perform privado.venda_recusar('desconto_invalido');
  end if;
  if pg_catalog.char_length(coalesce(v_esp, '')) > 2000 then
    perform privado.venda_recusar('condicoes_longas');
  end if;
  if v_esp ~ '[—–]' then
    perform privado.venda_recusar('condicoes_com_travessao');
  end if;
  if v_motivo is null then
    perform privado.venda_recusar('revisao_sem_motivo');
  end if;

  v_cond := privado.ficha_condicao(v_pv.valor_centavos, revisar_pedido_venda.forma_pagamento, v_pv.parcelas_max_sem_juros);
  v_antes := pg_catalog.jsonb_build_object('pacote_versao_id', v_k.pacote_versao_id, 'forma_pagamento', v_k.forma_pagamento,
    'modelo', v_k.modelo, 'taxa_centavos', v_k.taxa_deslocamento_centavos, 'desconto_centavos', v_k.desconto_centavos,
    'condicoes_especiais', v_k.condicoes_especiais is not null);

  update public.contrato k
     set pacote_versao_id = v_pv.id,
         valor_centavos = v_pv.valor_centavos,
         forma_pagamento = revisar_pedido_venda.forma_pagamento,
         parcelas = (v_cond ->> 'parcelas')::integer,
         modelo = revisar_pedido_venda.modelo,
         taxa_deslocamento_centavos = revisar_pedido_venda.taxa_deslocamento_centavos,
         desconto_centavos = coalesce(revisar_pedido_venda.desconto_centavos, (v_cond ->> 'desconto_centavos')::integer),
         condicoes_especiais = v_esp,
         aprovado_em = null,
         aprovado_por = null
   where k.id = v_k.id
  returning * into v_k;

  update public.oportunidade o
     set plano_interesse_pacote_id = v_pv.pacote_id,
         pagamento_preferido = case when revisar_pedido_venda.forma_pagamento = 'pix' then 'pix'
                                    else 'cartao_' || v_k.parcelas || 'x' end
   where o.id = (privado.venda_oportunidade(v_k.familia_id)).id;

  perform privado.venda_evento(v_k.familia_id, 'pedido', 'Pedido de venda revisado pelo comercial',
    pg_catalog.jsonb_build_object('contrato_id', v_k.id, 'motivo', v_motivo));
  perform privado.venda_log('pedido_revisado', 'contrato', v_k.id::text, v_antes,
    pg_catalog.jsonb_build_object('pacote_versao_id', v_pv.id, 'forma_pagamento', v_k.forma_pagamento,
      'modelo', v_k.modelo, 'taxa_centavos', v_k.taxa_deslocamento_centavos, 'desconto_centavos', v_k.desconto_centavos,
      'condicoes_especiais', v_esp is not null, 'com_motivo', true));

  return pg_catalog.jsonb_build_object('ok', true, 'contrato_id', v_k.id,
    'conta', privado.venda_conta(v_k.valor_centavos, v_k.taxa_deslocamento_centavos, v_k.desconto_centavos, v_k.parcelas));
end;
$$;
comment on function api.revisar_pedido_venda(uuid, uuid, text, text, integer, integer, text, text) is '[ficha] Revisão do pedido antes do contrato sair: pacote vigente, forma (parcelas pela forma), modelo, taxa e desconto em centavos (nulo = o do Pix pela regra), condições especiais (até 2000, sem travessão) e motivo obrigatório. Só com a ficha recebida e antes de gerar o contrato e a cobrança. Apaga a aprovação. Comercial ou diretoria, AAL2. Evento e log (condições só como sim ou não).';

create function api.aprovar_pedido_venda(contrato_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_k public.contrato;
  v_f public.familia;
begin
  perform privado.autorizar(array['comercial', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  select k.* into v_k from public.contrato k where k.id = aprovar_pedido_venda.contrato_id for update;
  if not found then
    perform privado.venda_recusar('contrato_inexistente');
  end if;
  if v_k.aprovado_em is not null then
    return pg_catalog.jsonb_build_object('ok', true, 'contrato_id', v_k.id, 'ja_aprovado', true);
  end if;
  if v_k.status <> 'aguardando_dados' or not privado.contrato_formulario_recebido(v_k) then
    perform privado.venda_recusar('pedido_fora_de_revisao', v_k.status::text);
  end if;
  if v_k.forma_pagamento is null then
    perform privado.venda_recusar('pedido_sem_forma');
  end if;
  select f.* into v_f from public.familia f where f.id = v_k.familia_id;
  if v_f.estado_sensivel in ('bloqueio_total', 'encerrado_sensivel') or v_f.nao_contatar then
    perform privado.venda_recusar('familia_em_estado_sensivel');
  end if;

  update public.contrato k set aprovado_em = pg_catalog.now(), aprovado_por = auth.uid() where k.id = v_k.id;

  perform privado.venda_evento(v_k.familia_id, 'pedido', 'Pedido de venda aprovado',
    pg_catalog.jsonb_build_object('contrato_id', v_k.id));
  perform privado.venda_log('pedido_aprovado', 'contrato', v_k.id::text, null,
    pg_catalog.jsonb_build_object('total_centavos',
      (privado.venda_conta(v_k.valor_centavos, v_k.taxa_deslocamento_centavos, v_k.desconto_centavos, v_k.parcelas) ->> 'total_centavos')::integer));
  return pg_catalog.jsonb_build_object('ok', true, 'contrato_id', v_k.id, 'ja_aprovado', false);
end;
$$;
comment on function api.aprovar_pedido_venda(uuid) is '[ficha] O comercial aprova o pedido revisado (contrato.aprovado_em e aprovado_por): só com a ficha recebida, com forma escolhida, antes de gerar o contrato, em família sem freio. Idempotente. Comercial ou diretoria, AAL2.';

create function api.pedido_cobranca(contrato_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_k  public.contrato;
  v_id uuid;
begin
  perform privado.autorizar(array['comercial', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  select k.* into v_k from public.contrato k where k.id = pedido_cobranca.contrato_id;
  if not found then
    perform privado.venda_recusar('contrato_inexistente');
  end if;
  if v_k.aprovado_em is null then
    perform privado.venda_recusar('pedido_sem_aprovacao');
  end if;
  if exists (select 1 from public.familia f where f.id = v_k.familia_id
             and (f.nao_contatar or f.estado_sensivel in ('bloqueio_total', 'encerrado_sensivel'))) then
    perform privado.venda_recusar('familia_em_estado_sensivel');
  end if;
  v_id := privado.cobranca_gerar(v_k.id);
  return privado.cobranca_dados_link(v_id);
end;
$$;
comment on function api.pedido_cobranca(uuid) is '[ficha] Cobrança do pedido aprovado, antes ou depois da assinatura (privado.cobranca_gerar, idempotente), e o que o servidor precisa para pedir o link à InfinitePay (valor da forma escolhida, parcelas do cartão, quem paga; nunca CPF). Comercial ou diretoria, AAL2.';

create function api.pedido_registrar_link(cobranca_id uuid, url text, slug text default null) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
begin
  perform privado.autorizar(array['comercial', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  if not exists (select 1 from public.cobranca c join public.contrato k on k.id = c.contrato_id
                 where c.id = pedido_registrar_link.cobranca_id and k.aprovado_em is not null) then
    perform privado.venda_recusar('pedido_sem_aprovacao');
  end if;
  return privado.cobranca_gravar_link(pedido_registrar_link.cobranca_id, pedido_registrar_link.url, pedido_registrar_link.slug);
end;
$$;
comment on function api.pedido_registrar_link(uuid, text, text) is '[ficha] Guarda o link de pagamento da cobrança de um pedido aprovado e cria a tarefa com o texto link_pagamento (privado.cobranca_gravar_link). Comercial ou diretoria, AAL2.';


-- =============================================================================
-- 7. Cobrança antes da assinatura; venda realizada só com os dois fatos
-- =============================================================================

-- O rabo da baixa (nota fiscal pendente, P2 até pagamento_confirmado e a
-- mensagem à família), agora só com contrato assinado e pago.
create function privado.venda_realizada(p_cobranca_id uuid, p_via text, p_primeira boolean) returns jsonb
  language plpgsql
  volatile
  set search_path = ''
  as $$
declare
  v_c       public.cobranca;
  v_k       public.contrato;
  v_f       public.familia;
  v_o       public.oportunidade;
  v_exec    uuid;
  v_semanas integer;
  v_urgente boolean := false;
  v_tarefa  uuid;
  v_chave   text;
  v_hoje    date := (pg_catalog.now() at time zone 'America/Sao_Paulo')::date;
begin
  select c.* into v_c from public.cobranca c where c.id = p_cobranca_id;
  select k.* into v_k from public.contrato k where k.id = v_c.contrato_id;
  select f.* into v_f from public.familia f where f.id = v_k.familia_id;

  -- nota fiscal pendente para o P43 (uma por cobrança)
  if not exists (select 1 from public.nota_fiscal n where n.cobranca_id = v_c.id) then
    insert into public.nota_fiscal (cobranca_id, provider, status)
    values (v_c.id, coalesce(privado.venda_parametro('nfse_provedor') #>> '{}', 'a_definir'), 'pendente');
  end if;

  perform privado.venda_andar_p2(v_f.id, 'cobranca_gerada', 'pagamento_confirmado', 'Pagamento confirmado');
  if not p_primeira then
    return pg_catalog.jsonb_build_object('prenatal_urgente', false);
  end if;

  -- automação pagamento_confirmado: a mensagem à família passa pelo freio
  v_o := privado.venda_oportunidade(v_f.id);
  v_exec := privado.venda_automacao_iniciar(v_f.id, 'pagamento_confirmado',
    pg_catalog.jsonb_build_object('cobranca_id', v_c.id, 'via', p_via));

  -- Urgência: a consulta pré-natal que o gatilho ao_pagar_cobranca (0021,
  -- P35) abriu no pagamento decide; aqui só escolhe o texto da mensagem.
  if v_f.dpp is not null and v_f.data_nascimento is null then
    select i.semanas into v_semanas from public.ig(v_f.dpp, v_hoje) as i;
    v_urgente := coalesce((select cp.urgente from public.consulta_prenatal cp
                            where cp.familia_id = v_f.id and cp.status in ('pendente', 'agendada', 'realizada')), false);
  end if;

  if v_exec is not null then
    v_chave := case when v_urgente then 'pagamento_confirmado_34s' else 'pagamento_confirmado' end;
    v_tarefa := privado.venda_criar_tarefa(
      v_f.id, 'outro',
      'Avisar a ' || v_f.nome_exibicao || ' que o pagamento foi confirmado',
      v_o.responsavel_id, case when v_urgente then 'alta' else 'normal' end::public.prioridade, pg_catalog.now(),
      v_chave, pg_catalog.jsonb_build_object('semanas', v_semanas),
      'operacional',
      pg_catalog.jsonb_build_object('acao', 'pagamento_confirmado', 'cobranca_id', v_c.id));
    if v_tarefa is not null and v_o.responsavel_id is null then
      update public.tarefa t set papel_responsavel = 'comercial' where t.id = v_tarefa;
    end if;
    perform privado.venda_automacao_concluir(v_exec);
  end if;

  return pg_catalog.jsonb_build_object('prenatal_urgente', v_urgente, 'semanas', v_semanas);
end;
$$;
comment on function privado.venda_realizada(uuid, text, boolean) is '[ficha] Venda realizada (contrato assinado e cobrança paga): nota fiscal pendente (P43), P2 de cobranca_gerada a pagamento_confirmado e, na primeira vez (p_primeira), a tarefa com o texto pagamento_confirmado ou pagamento_confirmado_34s, sob o freio. Chamada por cobranca_confirmar (pago depois de assinar) e por cobranca_gerar (assinado depois de pagar). Sem grant.';

create or replace function privado.cobranca_gerar(p_contrato_id uuid) returns uuid
  language plpgsql
  volatile
  set search_path = ''
  as $$
declare
  v_k      public.contrato;
  v_id     uuid;
  v_status public.status_cobranca;
  v_conta  jsonb;
  v_dias   numeric;
  v_hoje   date := (pg_catalog.now() at time zone 'America/Sao_Paulo')::date;
begin
  select k.* into v_k from public.contrato k where k.id = p_contrato_id for update;
  if not found or not (v_k.status = 'assinado'
                       or (v_k.aprovado_em is not null and v_k.status in ('gerado', 'enviado'))) then
    perform privado.venda_recusar('contrato_nao_assinado');
  end if;

  select c.id, c.status into v_id, v_status from public.cobranca c
  where c.contrato_id = v_k.id and c.status in ('aberta', 'vencida', 'paga')
  order by c.parcela, c.criado_em limit 1;
  if v_id is not null then
    -- a cobrança nasceu antes da assinatura: assinado agora, o P2 anda e, se
    -- já foi paga, a venda se realiza aqui
    if v_k.status = 'assinado'
       and privado.venda_andar_p2(v_k.familia_id, 'assinado', 'cobranca_gerada', 'Cobrança gerada')
       and v_status = 'paga' then
      perform privado.venda_realizada(v_id, 'assinatura', true);
    end if;
    return v_id;
  end if;

  v_dias := privado.venda_numero('cobranca', 'vencimento_dias');
  if v_dias is null or v_dias < 0 then
    perform privado.venda_recusar('cobranca_sem_parametro');
  end if;

  v_conta := privado.venda_conta(v_k.valor_centavos, v_k.taxa_deslocamento_centavos, v_k.desconto_centavos, 1);
  v_id := extensions.gen_random_uuid();
  insert into public.cobranca (id, criado_por, contrato_id, parcela, valor_centavos, vencimento, external_id, provider, status)
  values (v_id, auth.uid(), v_k.id, 1, (v_conta ->> 'total_centavos')::integer, v_hoje + v_dias::integer,
          v_id::text, 'infinitepay', 'aberta');

  perform privado.venda_andar_p2(v_k.familia_id, 'assinado', 'cobranca_gerada', 'Cobrança gerada');
  perform privado.venda_evento(v_k.familia_id, 'cobranca',
    'Cobrança gerada: ' || privado.formatar_reais((v_conta ->> 'total_centavos')::bigint),
    pg_catalog.jsonb_build_object('contrato_id', v_k.id, 'cobranca_id', v_id,
                                  'valor_centavos', (v_conta ->> 'total_centavos')::integer));
  perform privado.venda_log('cobranca_gerada', 'cobranca', v_id::text, null,
    pg_catalog.jsonb_build_object('contrato_id', v_k.id, 'valor_centavos', (v_conta ->> 'total_centavos')::integer,
                                  'vencimento', v_hoje + v_dias::integer, 'antes_da_assinatura', v_k.status <> 'assinado'));
  return v_id;
end;
$$;
comment on function privado.cobranca_gerar(uuid) is '[P32 item 1; ficha 0051] Cobrança do contrato assinado, ou do pedido aprovado já gerado ou enviado (antes da assinatura), com o total em centavos e external_id igual ao id (order_nsu da InfinitePay); vencimento em parametro.cobranca.vencimento_dias. Idempotente. Anda o P2 de assinado para cobranca_gerada; com a cobrança já existente e o contrato recém-assinado, anda o P2 e, se já paga, realiza a venda (privado.venda_realizada). Sem grant.';

create or replace function privado.cobranca_confirmar(
  p_cobranca_id     uuid,
  p_valor_pago      integer,
  p_parcelas        integer,
  p_metodo          text,
  p_transaction_nsu text,
  p_invoice_slug    text,
  p_recibo          text,
  p_via             text
) returns jsonb
  language plpgsql
  volatile
  set search_path = ''
  as $$
declare
  v_c       public.cobranca;
  v_k       public.contrato;
  v_f       public.familia;
  v_estagio public.estagio_p2;
begin
  select c.* into v_c from public.cobranca c where c.id = p_cobranca_id for update;
  if not found then
    return pg_catalog.jsonb_build_object('mudou', false, 'motivo', 'cobranca_nao_encontrada');
  end if;
  -- travado: a assinatura e o pagamento chegando juntos não podem se perder
  -- um do outro (cobranca_gerar também trava o contrato)
  select k.* into v_k from public.contrato k where k.id = v_c.contrato_id for update;
  select f.* into v_f from public.familia f where f.id = v_k.familia_id;

  if v_c.status = 'paga' then
    return pg_catalog.jsonb_build_object('mudou', false, 'motivo', 'ja_paga', 'cobranca_id', v_c.id);
  end if;
  if v_c.status in ('cancelada', 'estornada') then
    perform privado.venda_avisar('financeiro', 'alta',
      'Chegou um pagamento em cobrança ' || case v_c.status when 'cancelada' then 'cancelada' else 'estornada' end || ': confira antes de baixar',
      '/cobrancas/' || v_c.id::text);
    return pg_catalog.jsonb_build_object('mudou', false, 'motivo', 'cobranca_encerrada', 'cobranca_id', v_c.id);
  end if;
  if p_valor_pago is null or p_valor_pago < v_c.valor_centavos then
    perform privado.venda_avisar('financeiro', 'alta',
      'Chegou um pagamento abaixo do valor da cobrança: confira antes de baixar',
      '/cobrancas/' || v_c.id::text);
    return pg_catalog.jsonb_build_object('mudou', false, 'motivo', 'valor_divergente', 'cobranca_id', v_c.id);
  end if;

  -- O estágio do P2 é lido antes do update: o gatilho ao_pagar_cobranca (0021,
  -- P35) roda dentro dele e já leva o P2 a pagamento_confirmado quando está
  -- em cobranca_gerada (contrato assinado).
  v_estagio := (privado.venda_oportunidade(v_f.id)).estagio_p2;

  update public.cobranca c
     set status = 'paga',
         valor_pago_centavos = p_valor_pago,
         parcelas_cartao = p_parcelas,
         capture_method = p_metodo,
         transaction_nsu = coalesce(pg_catalog.left(p_transaction_nsu, 200), c.transaction_nsu),
         invoice_slug = coalesce(pg_catalog.left(p_invoice_slug, 200), c.invoice_slug),
         comprovante_url = p_recibo,
         pago_em = pg_catalog.now()
   where c.id = v_c.id;

  perform privado.venda_evento(v_f.id, 'cobranca',
    'Pagamento confirmado: ' || privado.formatar_reais(p_valor_pago::bigint),
    pg_catalog.jsonb_build_object('cobranca_id', v_c.id, 'valor_pago_centavos', p_valor_pago,
                                  'metodo', p_metodo, 'via', p_via));
  perform privado.venda_log('cobranca_baixada', 'cobranca', v_c.id::text, null,
    pg_catalog.jsonb_build_object('via', p_via, 'valor_pago_centavos', p_valor_pago, 'metodo', p_metodo,
                                  'parcelas_cartao', p_parcelas, 'antes_da_assinatura', v_k.status <> 'assinado'));

  -- pago antes de assinar: a baixa fica, e a venda se realiza na assinatura
  -- (privado.cobranca_gerar chamado pela automação pos_assinatura)
  if v_k.status <> 'assinado' then
    return pg_catalog.jsonb_build_object('mudou', true, 'cobranca_id', v_c.id, 'prenatal_urgente', false,
                                         'aguardando_assinatura', true);
  end if;

  return pg_catalog.jsonb_build_object('mudou', true, 'cobranca_id', v_c.id)
      || privado.venda_realizada(v_c.id, p_via, v_estagio is not distinct from 'cobranca_gerada');
end;
$$;
comment on function privado.cobranca_confirmar(uuid, integer, integer, text, text, text, text, text) is '[P32 itens 2 a 4; ficha 0051] Único caminho de baixa. Idempotente. Recusa, com aviso ao financeiro, pagamento em cobrança cancelada ou estornada e valor abaixo do da cobrança. Grava a baixa; com o contrato assinado, realiza a venda (privado.venda_realizada: nota fiscal pendente, P2 pagamento_confirmado, mensagem à família na primeira baixa). Pago antes de assinar, devolve aguardando_assinatura e a venda se realiza na assinatura. O acompanhamento e a consulta pré-natal vêm do gatilho ao_pagar_cobranca (0021), já no pagamento [confirmar: Leonardo]. Sem grant.';


-- =============================================================================
-- 8. Contrato: etapa e dados para o PDF
-- =============================================================================

create or replace function privado.contrato_etapa(p_k public.contrato) returns text
  language sql
  stable
  set search_path = ''
  as $$
  select case
           when p_k.id is null then 'sem_proposta'
           when p_k.status = 'rascunho' then 'sem_formulario'
           when p_k.status = 'aguardando_dados' and p_k.formulario_token_hash is not null
                and p_k.formulario_expira_em > pg_catalog.now() then 'aguardando_dados'
           when p_k.status = 'aguardando_dados' and p_k.formulario_token_hash is not null then 'formulario_vencido'
           when p_k.status = 'aguardando_dados' and p_k.ficha and p_k.aprovado_em is null then 'aguardando_aprovacao'
           when p_k.status = 'aguardando_dados' then 'pronto_para_gerar'
           when p_k.status = 'gerado' and p_k.enviado_em is not null and p_k.autentique_doc_id is null then 'envio_em_andamento'
           when p_k.status = 'gerado' then 'gerado'
           when p_k.status = 'enviado' then 'aguardando_assinatura'
           when p_k.status = 'assinado' then 'assinado'
           else p_k.status::text
         end
$$;
comment on function privado.contrato_etapa(public.contrato) is '[P31; ficha 0051] Etapa do contrato para a tela: sem_proposta, sem_formulario, aguardando_dados, formulario_vencido, aguardando_aprovacao (ficha recebida, pedido sem aprovação), pronto_para_gerar, gerado, envio_em_andamento, aguardando_assinatura, assinado. Sem grant.';

create or replace function api.dados_para_contrato(contrato_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_k       public.contrato;
  v_f       public.familia;
  v_o       public.oportunidade;
  v_pv      public.pacote_versao;
  v_pa      public.pacote;
  v_g       public.pessoa;
  v_gd      public.pessoa_dados_contrato;
  v_p       public.pessoa;
  v_pd      public.pessoa_dados_contrato;
  v_t       public.pessoa;
  v_modelo  jsonb := privado.venda_parametro('contrato_modelo');
  v_kz      jsonb := privado.venda_parametro('contrato_kraamzorg');
begin
  perform privado.autorizar(array['comercial', 'diretoria']::public.papel_usuario[], true);

  select k.* into v_k from public.contrato k where k.id = dados_para_contrato.contrato_id;
  if not found then
    perform privado.venda_recusar('contrato_inexistente');
  end if;
  if v_k.status not in ('aguardando_dados', 'gerado') or not privado.contrato_formulario_recebido(v_k) then
    perform privado.venda_recusar('formulario_pendente');
  end if;
  if v_k.enviado_em is not null then
    perform privado.venda_recusar('contrato_ja_enviado');
  end if;
  if v_k.ficha and v_k.aprovado_em is null then
    perform privado.venda_recusar('pedido_sem_aprovacao');
  end if;
  select f.* into v_f from public.familia f where f.id = v_k.familia_id;
  if v_f.estado_sensivel in ('bloqueio_total', 'encerrado_sensivel') or v_f.nao_contatar then
    perform privado.venda_recusar('familia_em_estado_sensivel');
  end if;
  if v_modelo is null or pg_catalog.jsonb_typeof(v_modelo -> 'clausulas') <> 'array' then
    perform privado.venda_recusar('modelo_sem_cadastro');
  end if;

  v_o := privado.venda_oportunidade(v_f.id);
  select pv.* into v_pv from public.pacote_versao pv where pv.id = v_k.pacote_versao_id;
  select pa.* into v_pa from public.pacote pa where pa.id = v_pv.pacote_id;

  select p.* into v_g from public.pessoa p where p.id = v_k.contratante_pessoa_id;
  select d.* into v_gd from public.pessoa_dados_contrato d where d.pessoa_id = v_g.id;
  if v_g.id is null or v_gd.cpf is null or v_gd.data_nascimento is null or v_gd.endereco_residencial is null
     or v_g.email is null then
    perform privado.venda_recusar('dados_incompletos');
  end if;
  if v_k.pagador_pessoa_id is not null then
    select p.* into v_p from public.pessoa p where p.id = v_k.pagador_pessoa_id;
    select d.* into v_pd from public.pessoa_dados_contrato d where d.pessoa_id = v_p.id;
    if v_pd.cpf is null or v_pd.endereco_residencial is null then
      perform privado.venda_recusar('dados_incompletos');
    end if;
  end if;
  if v_k.testemunha_pessoa_id is not null then
    select p.* into v_t from public.pessoa p where p.id = v_k.testemunha_pessoa_id;
  end if;

  perform privado.registrar_leitura('pessoa_dados_contrato', v_g.id::text,
    pg_catalog.jsonb_build_object('funcao', 'api.dados_para_contrato', 'completo', true));
  if v_p.id is not null then
    perform privado.registrar_leitura('pessoa_dados_contrato', v_p.id::text,
      pg_catalog.jsonb_build_object('funcao', 'api.dados_para_contrato', 'completo', true));
  end if;

  return pg_catalog.jsonb_build_object(
    'contrato', pg_catalog.jsonb_build_object(
      'id', v_k.id,
      'variante', case when v_o.para_quem = 'presente' then 'presente' else 'completa' end,
      'modelo', coalesce(v_k.modelo, case when v_pa.gemelar then 'gemelar' else 'padrao' end),
      'forma_pagamento', v_k.forma_pagamento,
      'condicoes_especiais', v_k.condicoes_especiais,
      'valor_centavos', v_k.valor_centavos,
      'taxa_centavos', v_k.taxa_deslocamento_centavos,
      'desconto_centavos', v_k.desconto_centavos,
      'parcelas', v_k.parcelas,
      'conta', privado.venda_conta(v_k.valor_centavos, v_k.taxa_deslocamento_centavos, v_k.desconto_centavos, v_k.parcelas),
      'parcelas_max_sem_juros', v_pv.parcelas_max_sem_juros),
    'pacote', pg_catalog.jsonb_build_object('nome', v_pa.nome, 'linha', v_pa.linha, 'dias', v_pa.dias,
      'gemelar', v_pa.gemelar, 'horas_por_visita', v_pv.horas_por_visita),
    'familia', pg_catalog.jsonb_build_object('id', v_f.id, 'endereco_atendimento', v_f.endereco_atendimento),
    'contratante', pg_catalog.jsonb_build_object('nome', v_g.nome, 'email', v_g.email, 'cpf', v_gd.cpf,
      'data_nascimento', v_gd.data_nascimento, 'endereco', v_gd.endereco_residencial,
      'estado_civil', v_gd.estado_civil, 'profissao', v_gd.profissao),
    'pagador', case when v_p.id is not null then pg_catalog.jsonb_build_object('nome', v_p.nome, 'email', v_p.email,
      'cpf', v_pd.cpf, 'endereco', v_pd.endereco_residencial) end,
    'testemunha', case when v_t.id is not null then pg_catalog.jsonb_build_object('nome', v_t.nome, 'email', v_t.email) end,
    'modelo', v_modelo,
    'kraamzorg', v_kz,
    'template_versao_atual', v_modelo ->> 'versao');
end;
$$;
comment on function api.dados_para_contrato(uuid) is '[P31 item 1; ficha 0051] Tudo o que o PDF do contrato imprime, com CPF e endereço completos, mais modelo (padrao, gemelar ou extensao), forma de pagamento, condições especiais, estado civil e profissão: só depois do formulário seguro recebido (e, no pedido de venda, da aprovação), antes do envio, em família sem freio. Grava a leitura de pessoa_dados_contrato no log de auditoria. Comercial e diretoria, AAL2.';


-- =============================================================================
-- 9. Execute e trava
-- =============================================================================

revoke execute on function privado.ficha_taxa(uuid, integer)                 from public, anon, authenticated, service_role;
revoke execute on function privado.ficha_condicao(integer, text, integer)    from public, anon, authenticated, service_role;
revoke execute on function privado.cpf_mascarado(text)                       from public, anon, authenticated, service_role;
revoke execute on function privado.ficha_pacotes(uuid)                       from public, anon, authenticated, service_role;
revoke execute on function privado.ficha_pacote_vigente(uuid)                from public, anon, authenticated, service_role;
revoke execute on function privado.ficha_aplicar(uuid, uuid, text)           from public, anon, authenticated, service_role;
revoke execute on function privado.ficha_do_token(text)                      from public, anon, authenticated, service_role;
revoke execute on function privado.venda_realizada(uuid, text, boolean)      from public, anon, authenticated, service_role;

revoke execute on function public.formulario_contrato_abrir(text, text)         from public, anon, authenticated;
revoke execute on function public.formulario_contrato_enviar(text, jsonb, text) from public, anon, authenticated;
grant execute on function public.formulario_contrato_abrir(text, text)         to service_role;
grant execute on function public.formulario_contrato_enviar(text, jsonb, text) to service_role;

revoke execute on function api.gerar_link_ficha_pedido(uuid, text, uuid, text, text)                     from public, anon, service_role;
revoke execute on function api.pedido_venda(uuid)                                                       from public, anon, service_role;
revoke execute on function api.revisar_pedido_venda(uuid, uuid, text, text, integer, integer, text, text) from public, anon, service_role;
revoke execute on function api.aprovar_pedido_venda(uuid)                                               from public, anon, service_role;
revoke execute on function api.pedido_cobranca(uuid)                                                    from public, anon, service_role;
revoke execute on function api.pedido_registrar_link(uuid, text, text)                                  from public, anon, service_role;
grant execute on function api.gerar_link_ficha_pedido(uuid, text, uuid, text, text)                     to authenticated;
grant execute on function api.pedido_venda(uuid)                                                       to authenticated;
grant execute on function api.revisar_pedido_venda(uuid, uuid, text, text, integer, integer, text, text) to authenticated;
grant execute on function api.aprovar_pedido_venda(uuid)                                               to authenticated;
grant execute on function api.pedido_cobranca(uuid)                                                    to authenticated;
grant execute on function api.pedido_registrar_link(uuid, text, text)                                  to authenticated;

do $$
declare
  v_lista text;
begin
  select string_agg(p.oid::regprocedure::text, ', ')
    into v_lista
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'api'
    and (not p.prosecdef
         or not coalesce(p.proconfig @> array['search_path=""'], false)
         or p.proacl is null
         or exists (select 1 from pg_catalog.aclexplode(p.proacl) a
                    where a.grantee = 0 and a.privilege_type = 'EXECUTE')
         or has_function_privilege('anon', p.oid, 'execute')
         or has_function_privilege('service_role', p.oid, 'execute'));
  if v_lista is not null then
    raise exception 'função de api fora da regra (security definer, search_path vazio, só authenticated): %', v_lista;
  end if;

  select string_agg(p.oid::regprocedure::text, ', ')
    into v_lista
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname like 'formulario\_contrato\_%'
    and (not p.prosecdef
         or not coalesce(p.proconfig @> array['search_path=""'], false)
         or has_function_privilege('anon', p.oid, 'execute')
         or has_function_privilege('authenticated', p.oid, 'execute')
         or not has_function_privilege('service_role', p.oid, 'execute'));
  if v_lista is not null then
    raise exception 'função do formulário público fora da regra (security definer, search_path vazio, só service_role): %', v_lista;
  end if;

  select string_agg(p.oid::regprocedure::text, ', ')
    into v_lista
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'privado'
    and (has_function_privilege('authenticated', p.oid, 'execute')
         or (has_function_privilege('service_role', p.oid, 'execute') and p.proname like 'formulario\_contrato\_%'))
    and p.proname not in ('tem_papel', 'familias_atribuidas', 'aal2', 'sem_acento');
  if v_lista is not null then
    raise exception 'função de privado executável fora da lista do PRD 11.10: %', v_lista;
  end if;
end $$;
