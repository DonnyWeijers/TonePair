// Hands a file made in the page to the user: a download. Nothing is sent anywhere.

export async function saveFile(name: string, text: string, type = 'application/octet-stream'): Promise<void> {
  const file = new File([text], name, { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
