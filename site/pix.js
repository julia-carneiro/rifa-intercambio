// Gera o "Pix copia e cola" (BR Code estático com valor), padrão EMV do Banco Central.
(function () {
  const tlv = (id, val) => id + String(val.length).padStart(2, '0') + val;

  const limpar = (s, max) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^A-Za-z0-9 ]/g, '')
      .trim()
      .toUpperCase()
      .slice(0, max);

  function crc16(str) {
    const bytes = new TextEncoder().encode(str);
    let crc = 0xffff;
    for (const b of bytes) {
      crc ^= b << 8;
      for (let i = 0; i < 8; i++) {
        crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
      }
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  }

  function brcode({ chave, nome, cidade, valor, txid }) {
    const conta = tlv('00', 'br.gov.bcb.pix') + tlv('01', chave.trim());
    const id = (String(txid || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 25)) || '***';
    let payload =
      tlv('00', '01') +
      tlv('26', conta) +
      tlv('52', '0000') +
      tlv('53', '986') +
      (valor > 0 ? tlv('54', Number(valor).toFixed(2)) : '') +
      tlv('58', 'BR') +
      tlv('59', limpar(nome, 25) || 'RECEBEDOR') +
      tlv('60', limpar(cidade, 15) || 'BRASIL') +
      tlv('62', tlv('05', id)) +
      '6304';
    return payload + crc16(payload);
  }

  window.Pix = { brcode, crc16 };
})();
