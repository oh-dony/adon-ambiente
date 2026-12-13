# adon · ambiente para LG webOS

YouTube na TV LG que **pinta as lâmpadas da sala com as cores do vídeo**. Quando o
vídeo muda, o app lê a thumbnail, tira as cores dominantes e manda para duas
lâmpadas Elgin Smart (plataforma Tuya):

- **luz da sala** recebe a cor principal;
- **abajur** recebe a cor de destaque (ou a complementar, se a thumbnail não tiver
  contraste).

Fork do [webosbrew/youtube-webos](https://github.com/webosbrew/youtube-webos)
(GPL-3.0): a interface é a do YouTube para TV, com login, busca por voz e controle.
O README original está em [README.upstream.md](README.upstream.md).

## Como funciona

| Etapa | Onde |
|---|---|
| Percebe a troca de vídeo (`#/watch?v=ID` muda, inclusive no autoplay) | `src/ambiente/index.ts`, `video.ts` |
| Baixa `img.youtube.com/vi/ID/hqdefault.jpg` e reduz para 64×48 | `index.ts` |
| Ignora preto, branco e cinza; escolhe a principal e o destaque | `color.ts` |
| Assina e envia para a Tuya Cloud (token, renovação, retry) | `tuya.ts`, `sha256.ts` |
| Círculos discretos com as cores, por 8 s | `overlay.ts`, `ambiente.css` |

- Só muda as luzes quando o **vídeo muda**, nunca durante o mesmo vídeo.
- Brilho em 80%. Lâmpadas com `colour_data_v2` (0–1000) e `colour_data` (0–255)
  são detectadas sozinhas.
- Se algo falhar, o vídeo segue tocando: o erro vai para o console e aparece um
  aviso discreto no canto.
- **Anúncios não são bloqueados** por padrão (a opção do fork original ficou
  desligada).

## Configurar (botão verde do controle)

O painel tem a seção **Lâmpadas**: região, Access ID, Access Secret, device ID
da sala e do abajur, e o botão **Testar lâmpadas** (sala fica vermelha, abajur
azul). Tudo fica salvo na TV. Para não digitar com o controle, copie
`.env.example` para `.env.local` e preencha: os valores entram no pacote como ponto
de partida. Nada disso vai para o git (uso pessoal: quem tiver o `.ipk` tem as chaves).

## Tuya IoT Platform: chaves e lâmpadas

1. **Conta**: crie em <https://platform.tuya.com> (plano grátis "Trial" basta).
2. **Projeto**: *Cloud › Development › Create Cloud Project*.
   - Development Method: *Smart Home*.
   - Data Center: **Western America** (contas do Brasil). Se for outro, mude a
     região no painel (`eu`, `cn`, `in`…).
   - Na aba *Service API*, autorize ao menos **IoT Core** e **Authorization**.
3. **Chaves**: na aba *Overview* do projeto estão o **Access ID/Client ID** e o
   **Access Secret/Client Secret**.
4. **Vincular as lâmpadas**: aba *Devices › Link App Account › Add App Account* e
   leia o QR code com o app no celular (*Eu › ícone de leitura*, no canto).
   - A Tuya aceita os apps **Tuya Smart** e **Smart Life**. O **Elgin Smart** é um
     app de marca própria e pode não aparecer: nesse caso, instale o Smart Life,
     remova as lâmpadas do Elgin Smart e pareie de novo no Smart Life. Elas
     continuam funcionando normalmente.
5. **Device IDs**: depois de vincular, aparecem na aba *Devices*, com o nome
   dado no app. Também dá para achar na rede local:
   ```bash
   docker run --rm --network host python:3.12-slim sh -c \
     'pip -q install tinytuya && cd /tmp && python -m tinytuya scan'
   ```

> O plano grátis do IoT Core vale por um período (hoje 1 mês) e precisa ser
> estendido em *Cloud › Cloud Services › IoT Core*; senão as chamadas param.

## Desenvolvimento (tudo via Docker)

```bash
./tv setup       # 1ª vez: imagem + dependências
./tv test        # testes unitários (cores, Tuya, assinatura)
./tv add 192.168.0.2 && ./tv key   # cadastra a TV (Developer Mode ligado)
./tv install     # build + .ipk + instala + abre na TV
./tv debug       # Web Inspector remoto
```

A TV precisa do app **Developer Mode** ligado (expira em 50 h; renove pelo app).
