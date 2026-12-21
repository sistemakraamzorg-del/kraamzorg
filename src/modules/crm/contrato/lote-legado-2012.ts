/**
 * Lote fixo da busca dos PDFs na Autentique: as 14 vendas antigas importadas
 * em 20/12 (controle-importacao-18-maes-v2.csv, fora 36, 53, 61 e 63), por
 * número da venda e ids. Sem nome nem contato aqui: o servidor lê o resto do
 * banco. A rota só aceita contratos desta lista.
 */
export const LOTE_LEGADO_2012 = [
  { venda: 31, contratoId: "3ad3b9d9-ab91-4b66-ada6-bdeee9a4efc2", familiaId: "eef72e73-a688-4e01-a045-5514fcc7c68b" },
  { venda: 44, contratoId: "ea2b0515-9793-41e3-b3e5-492e940b53b6", familiaId: "79c83165-a12b-4117-9841-135d102a2fe0" },
  { venda: 45, contratoId: "9f455b1e-8390-49e2-b6ea-44ecd9c8b44f", familiaId: "f52009f5-c8ef-4764-9a27-6c8f1fb1ff57" },
  { venda: 47, contratoId: "17c8c857-7c9d-4aac-83f1-dbc234fb3339", familiaId: "303889ca-2b3d-4bea-8ceb-e598430b0c2d" },
  { venda: 51, contratoId: "5a8f7d5f-1a6f-49a7-8448-91c889a8f63e", familiaId: "35fc5546-5523-49e6-aacb-1efa53e1ea4f" },
  { venda: 52, contratoId: "a75ef55f-21ff-4cf5-914f-f6d9a5e7a3df", familiaId: "693d0d17-f140-46a9-b19a-de78586daa97" },
  { venda: 54, contratoId: "c0e21aaa-0e28-4c71-a748-966635b08831", familiaId: "f11eeaea-24dd-4c52-a9c0-473aaeea6190" },
  { venda: 55, contratoId: "a9116628-de24-47a8-8610-ab1c6e7b354f", familiaId: "e6da6053-9041-48ba-ab80-24b35ad3b04b" },
  { venda: 56, contratoId: "10fdd7a7-1b44-4806-ad96-d5c48a6dd26b", familiaId: "88468579-72eb-4252-b98e-8c89414da470" },
  { venda: 57, contratoId: "b542391a-0601-4053-a980-a822ca29b0b5", familiaId: "7c20ac61-19e8-476a-9bac-14ed59f1f93b" },
  { venda: 58, contratoId: "b06c8e18-954d-412f-89dd-517f653ba5e3", familiaId: "c41f3cfe-4f42-4e72-a3c4-d22037b78f22" },
  { venda: 59, contratoId: "3129b368-7854-41b9-b21e-da150519e89c", familiaId: "d966ec2b-808c-4bdf-9261-f323a1f4c2fe" },
  { venda: 60, contratoId: "81a31781-4c32-4652-90fc-d9f165832df7", familiaId: "862235c8-3bd2-46dc-adfb-2d1890d7efde" },
  { venda: 62, contratoId: "2ec27e1b-b94f-4e3d-ac02-be51e532e2e9", familiaId: "6926513f-d99c-46d7-ae40-d9f72e6a8875" },
] as const;
