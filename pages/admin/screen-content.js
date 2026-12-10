import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  AlertDescription,
  AlertDialog,
  AlertDialogBody,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogOverlay,
  AlertIcon,
  Box,
  Button,
  Center,
  Flex,
  Grid,
  HStack,
  Image,
  ListItem,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalHeader,
  ModalOverlay,
  Spinner,
  Text,
  UnorderedList,
  VStack,
  useToast
} from '@chakra-ui/react';
import { FaArrowLeft, FaListOl, FaTv } from 'react-icons/fa';
import { ModernContainer, ModernHeader, GlassCard } from '../../components/theme/ModernTheme';
import { useAuth } from '../../contexts/AuthContext';
import {
  acceptFor,
  describeApiError,
  mediaUrl,
  moveItem,
  precheckFile,
  uploadWarningMessages
} from '../../lib/screenContent/adminUi.js';
import {
  deleteItem,
  listContent,
  patchItem,
  saveOrder,
  uploadFile
} from '../../components/screen-content/api';
import ConfigPanel from '../../components/screen-content/ConfigPanel';
import UploadPanel, { UploadProgress } from '../../components/screen-content/UploadPanel';
import ContentRow from '../../components/screen-content/ContentRow';
import SectionCard from '../../components/screen-content/SectionCard';

const ORDER_TOAST_ID = 'screen-content-order';

function HowItWorks() {
  return (
    <Alert status="info" borderRadius="xl" alignItems="flex-start" bg="rgba(219, 234, 254, 0.85)">
      <AlertIcon mt={1} />
      <Box>
        <Text fontWeight="bold" color="secondary.800" mb={1}>
          ¿Cómo funciona?
        </Text>
        <UnorderedList fontSize="sm" color="secondary.700" spacing={1}>
          <ListItem>El contenido solo se reproduce cuando no se está llamando a ningún paciente.</ListItem>
          <ListItem>Cuando llega un llamado, el contenido se corta en ese instante y el llamado se ve completo.</ListItem>
          <ListItem>Se muestra en el orden de la lista, solo lo que está encendido, y vuelve a empezar al terminar.</ListItem>
          <ListItem>Los cambios llegan a las pantallas en aproximadamente un minuto.</ListItem>
        </UnorderedList>
      </Box>
    </Alert>
  );
}

function PreviewModal({ item, onClose }) {
  return (
    <Modal isOpen={Boolean(item)} onClose={onClose} size="3xl" isCentered>
      <ModalOverlay backdropFilter="blur(6px)" />
      <ModalContent mx={3} borderRadius="2xl">
        <ModalHeader pr={12} noOfLines={2}>
          {item?.title}
        </ModalHeader>
        <ModalCloseButton aria-label="Cerrar vista previa" />
        <ModalBody pb={6}>
          {item &&
            (item.kind === 'video' ? (
              <Box as="video" src={mediaUrl(item)} controls preload="metadata" playsInline w="100%" maxH="70vh" bg="black" borderRadius="lg" />
            ) : (
              <Image src={mediaUrl(item)} alt={item.title} w="100%" maxH="70vh" objectFit="contain" borderRadius="lg" />
            ))}
        </ModalBody>
      </ModalContent>
    </Modal>
  );
}

function DeleteDialog({ item, deleting, onConfirm, onClose }) {
  const cancelRef = useRef(null);
  return (
    <AlertDialog isOpen={Boolean(item)} leastDestructiveRef={cancelRef} onClose={onClose} isCentered>
      <AlertDialogOverlay>
        <AlertDialogContent mx={3} borderRadius="2xl">
          <AlertDialogHeader fontSize="lg" fontWeight="bold">
            Eliminar contenido
          </AlertDialogHeader>
          <AlertDialogBody>
            ¿Eliminar «{item?.title}»? Se quita de la lista y deja de mostrarse en la pantalla. Esta acción no se
            puede deshacer.
          </AlertDialogBody>
          <AlertDialogFooter gap={3}>
            <Button ref={cancelRef} onClick={onClose} isDisabled={deleting}>
              Cancelar
            </Button>
            <Button colorScheme="red" onClick={onConfirm} isLoading={deleting} loadingText="Eliminando">
              Eliminar
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialogOverlay>
    </AlertDialog>
  );
}

function Counter({ label, value, color }) {
  return (
    <Box textAlign="center">
      <Text fontSize="xs" color="secondary.600">
        {label}
      </Text>
      <Text fontSize="lg" fontWeight="bold" color={color}>
        {value}
      </Text>
    </Box>
  );
}

export default function ScreenContentAdmin() {
  const toast = useToast();
  const { logout } = useAuth();
  const [items, setItems] = useState([]);
  const [config, setConfig] = useState(null);
  const [status, setStatus] = useState('loading');
  const [pending, setPending] = useState({});
  const [reordering, setReordering] = useState(false);
  const [upload, setUpload] = useState(null);
  const [lastUploadedId, setLastUploadedId] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const [preview, setPreview] = useState(null);
  const abortRef = useRef(null);
  const replaceInputRef = useRef(null);
  const replaceTargetRef = useRef(null);

  const notify = useCallback(
    (status, title, description, extra = {}) =>
      toast({ status, title, description, duration: status === 'error' ? 7000 : 4000, isClosable: true, position: 'top', ...extra }),
    [toast]
  );

  const reloadItems = useCallback(async () => {
    try {
      const data = await listContent();
      setItems(data.items);
    } catch {
      // The failure that triggered the reload was already reported.
    }
  }, []);

  const handleFailure = useCallback(
    (error, title) => {
      if (error?.code === 'ABORTED') {
        notify('info', 'Carga cancelada', 'No se subió ningún archivo.');
        return;
      }
      if (error?.status === 401) {
        notify('error', 'Sesión expirada', describeApiError(error));
        logout();
        return;
      }
      notify('error', title, describeApiError(error));
      if (error?.code === 'STALE_LIST' || error?.code === 'NOT_FOUND') reloadItems();
    },
    [logout, notify, reloadItems]
  );

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const data = await listContent();
      setItems(data.items);
      setConfig(data.config);
      setStatus('ready');
    } catch (error) {
      setStatus('error');
      handleFailure(error, 'No se pudo cargar el contenido');
    }
  }, [handleFailure]);

  // Load once on mount, independent of the identity of the auth callbacks.
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    loadRef.current();
  }, []);

  useEffect(() => {
    if (!upload) return undefined;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [upload]);

  const replaceInList = (updated) => setItems((list) => list.map((it) => (it.id === updated.id ? updated : it)));

  const withPending = async (id, action) => {
    setPending((current) => ({ ...current, [id]: true }));
    try {
      return await action();
    } finally {
      setPending((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
    }
  };

  const handleToggle = (item) =>
    withPending(item.id, async () => {
      try {
        const updated = await patchItem(item.id, { active: !item.active });
        replaceInList(updated);
        notify(
          'success',
          updated.active ? 'Encendido' : 'Apagado',
          updated.active ? `«${updated.title}» se va a mostrar en la pantalla.` : `«${updated.title}» ya no se muestra en la pantalla.`
        );
      } catch (error) {
        handleFailure(error, 'No se pudo cambiar');
      }
    });

  const patchAndReport = (item, patch, successTitle, failureTitle) =>
    withPending(item.id, async () => {
      try {
        replaceInList(await patchItem(item.id, patch));
        notify('success', successTitle);
        return true;
      } catch (error) {
        handleFailure(error, failureTitle);
        return false;
      }
    });

  const handleRename = (item, title) => patchAndReport(item, { title }, 'Título actualizado', 'No se cambió el título');
  const handleSeconds = (item, imageSeconds) =>
    patchAndReport(item, { imageSeconds }, 'Tiempo actualizado', 'No se cambió el tiempo');

  const handleMove = async (index, delta) => {
    if (reordering) return;
    const previous = items;
    const next = moveItem(previous, index, index + delta);
    if (next === previous) return;
    const moved = previous[index];
    setItems(next);
    setReordering(true);
    try {
      await saveOrder(next.map((it) => it.id));
      const message = { status: 'success', title: 'Orden guardado', description: `«${moved.title}» quedó en la posición ${index + delta + 1}.`, duration: 2000 };
      if (toast.isActive(ORDER_TOAST_ID)) toast.update(ORDER_TOAST_ID, message);
      else toast({ ...message, id: ORDER_TOAST_ID, isClosable: true, position: 'top' });
    } catch (error) {
      setItems(previous);
      handleFailure(error, 'No se pudo cambiar el orden');
    } finally {
      setReordering(false);
    }
  };

  const startUpload = async ({ file, mimeType, title, replaceItem }) => {
    if (abortRef.current) return false;
    setUpload({ fileName: file.name, progress: 0, replaceTitle: replaceItem?.title });
    const { promise, abort } = uploadFile({
      file,
      mimeType,
      title: replaceItem ? undefined : title,
      replaceId: replaceItem?.id,
      onProgress: (progress) => setUpload((current) => current && { ...current, progress })
    });
    abortRef.current = abort;
    try {
      const { item, warnings } = await promise;
      if (replaceItem) {
        replaceInList(item);
        notify('success', 'Archivo reemplazado', `«${item.title}» conserva su lugar en la lista y su estado.`);
      } else {
        setItems((list) => [...list, item]);
        setLastUploadedId(item.id);
        notify('success', 'Archivo subido', `«${item.title}» está al final de la lista y quedó apagado. Enciéndelo para mostrarlo en la pantalla.`, { duration: 8000 });
      }
      uploadWarningMessages(warnings).forEach((text) => notify('info', 'Nota sobre el video', text, { duration: 8000 }));
      return true;
    } catch (error) {
      handleFailure(error, replaceItem ? 'No se reemplazó el archivo' : 'No se subió el archivo');
      return false;
    } finally {
      abortRef.current = null;
      setUpload(null);
    }
  };

  const cancelUpload = () => abortRef.current?.();

  const openReplace = (item) => {
    if (upload || !replaceInputRef.current) return;
    replaceTargetRef.current = item;
    replaceInputRef.current.accept = acceptFor(item.kind);
    replaceInputRef.current.click();
  };

  const onReplaceFile = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    const item = replaceTargetRef.current;
    if (!file || !item) return;
    const check = precheckFile(file, { expectedKind: item.kind });
    if (!check.ok) {
      notify('error', 'No se puede usar ese archivo', check.error);
      return;
    }
    startUpload({ file, mimeType: check.mimeType, replaceItem: item });
  };

  const confirmDelete = async () => {
    const item = toDelete;
    if (!item) return;
    await withPending(item.id, async () => {
      try {
        await deleteItem(item.id);
        setItems((list) => list.filter((it) => it.id !== item.id));
        notify('success', 'Contenido eliminado', `«${item.title}» ya no está en la lista.`);
      } catch (error) {
        handleFailure(error, 'No se pudo eliminar');
      }
    });
    setToDelete(null);
  };

  const handleConfigSaved = (saved) => {
    setConfig(saved);
    notify('success', 'Configuración guardada', 'Las pantallas la aplican en aproximadamente un minuto.');
  };

  const activeCount = items.filter((it) => it.active).length;

  let listNote = null;
  if (config && !config.enabled) {
    listNote = 'El contenido está apagado en la configuración general: la pantalla muestra los consejos de siempre.';
  } else if (items.length > 0 && activeCount === 0) {
    listNote = 'Ningún contenido está encendido: la pantalla muestra los consejos de siempre.';
  }

  return (
    <ModernContainer>
      <Box w="100%" maxW="1200px" mx="auto">
        <ModernHeader title="Contenido de la pantalla de espera" subtitle="Videos e imágenes para la sala de espera" />

        <GlassCard p={4} mb={5}>
          <Flex align="center" gap={4} justify="space-between" wrap="wrap">
            <Button leftIcon={<FaArrowLeft />} onClick={() => window.history.back()} variant="outline" colorScheme="gray" size="sm">
              Volver
            </Button>
            <HStack spacing={6}>
              <Counter label="En la lista" value={items.length} color="primary.600" />
              <Counter label="Se muestran" value={activeCount} color="success" />
              <Counter label="Apagados" value={items.length - activeCount} color="warning" />
            </HStack>
          </Flex>
        </GlassCard>

        {status === 'loading' && (
          <Center py={16}>
            <VStack spacing={3}>
              <Spinner size="xl" thickness="4px" color="primary.500" />
              <Text color="secondary.600">Cargando contenido…</Text>
            </VStack>
          </Center>
        )}

        {status === 'error' && (
          <Alert status="error" borderRadius="xl" flexWrap="wrap" gap={3}>
            <AlertIcon />
            <AlertDescription flex="1">No se pudo cargar el contenido de la pantalla.</AlertDescription>
            <Button size="sm" onClick={load}>
              Reintentar
            </Button>
          </Alert>
        )}

        {status === 'ready' && (
          <VStack align="stretch" spacing={5}>
            <HowItWorks />

            <Grid templateColumns={{ base: 'minmax(0, 1fr)', lg: 'repeat(2, minmax(0, 1fr))' }} gap={5}>
              <ConfigPanel config={config} onSaved={handleConfigSaved} onFailure={handleFailure} />
              <UploadPanel
                upload={upload && !upload.replaceTitle ? upload : null}
                blocked={Boolean(upload?.replaceTitle)}
                onUpload={startUpload}
                onCancel={cancelUpload}
              />
            </Grid>

            <SectionCard
              icon={FaListOl}
              title="Lista de reproducción"
              accent="linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%)"
              actions={
                <Text fontSize="sm" color="secondary.600">
                  Este es el orden en que se ve en la pantalla.
                </Text>
              }
            >
              <input ref={replaceInputRef} type="file" hidden aria-hidden="true" tabIndex={-1} onChange={onReplaceFile} />

              {upload?.replaceTitle && (
                <Box mb={4} p={4} bg="white" borderRadius="xl" border="1px solid" borderColor="primary.200">
                  <UploadProgress upload={upload} onCancel={cancelUpload} />
                </Box>
              )}

              {listNote && (
                <Alert status="warning" borderRadius="lg" mb={4} fontSize="sm">
                  <AlertIcon />
                  <AlertDescription>{listNote}</AlertDescription>
                </Alert>
              )}

              {items.length === 0 ? (
                <VStack py={10} spacing={2} textAlign="center" color="secondary.500">
                  <Box as={FaTv} fontSize="4xl" mb={2} aria-hidden="true" />
                  <Text fontSize="lg" fontWeight="semibold" color="secondary.700">
                    Todavía no hay contenido
                  </Text>
                  <Text maxW="460px">
                    Sube un video o una imagen en «Subir contenido». Después enciéndelo aquí para que aparezca en la pantalla de espera.
                  </Text>
                </VStack>
              ) : (
                <VStack as="ol" align="stretch" spacing={3} m={0} p={0} aria-label="Contenido en orden de reproducción">
                  {items.map((item, index) => (
                    <ContentRow
                      key={item.id}
                      item={item}
                      index={index}
                      total={items.length}
                      defaultSeconds={config?.defaultImageSeconds}
                      pending={Boolean(pending[item.id])}
                      reordering={reordering}
                      uploadBusy={Boolean(upload)}
                      highlighted={item.id === lastUploadedId}
                      onMove={handleMove}
                      onToggle={handleToggle}
                      onRename={handleRename}
                      onSetSeconds={handleSeconds}
                      onReplace={openReplace}
                      onDelete={setToDelete}
                      onPreview={setPreview}
                    />
                  ))}
                </VStack>
              )}
            </SectionCard>
          </VStack>
        )}
      </Box>

      <PreviewModal item={preview} onClose={() => setPreview(null)} />
      <DeleteDialog
        item={toDelete}
        deleting={Boolean(toDelete && pending[toDelete.id])}
        onConfirm={confirmDelete}
        onClose={() => {
          if (!(toDelete && pending[toDelete.id])) setToDelete(null);
        }}
      />
    </ModernContainer>
  );
}
