import { useState, useMemo, useCallback } from "react";
import { useDialog } from "./useDialog";
import { useToast } from "./useToast";

interface PaginationState {
  currentPage: number;
  pageSize: number;
}

interface UseModuleDataProps<T> {
  initialData: T[];
  filterFn: (item: T, query: string, filters: Record<string, unknown>) => boolean;
  deleteMessage?: string;
  deleteTitle?: string;
  onDeleteItem?: (item: T) => Promise<void> | void;
}

export function useModuleData<T extends { id: string | number }>({
  initialData,
  filterFn,
  deleteTitle = "Delete Item",
  deleteMessage = "Are you sure you want to permanently delete this item? This action is irreversible.",
  onDeleteItem,
}: UseModuleDataProps<T>) {
  const dialog = useDialog();
  const toast = useToast();

  const [data, setData] = useState<T[]>(initialData);
  const [searchQuery, setSearchQuery] = useState("");
  const [filters, setFilters] = useState<Record<string, unknown>>({});
  const [pagination, setPagination] = useState<PaginationState>({
    currentPage: 1,
    pageSize: 5,
  });

  // Drawer / Modal overlay states
  const [selectedItem, setSelectedItem] = useState<T | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);

  // Filtered and searched data
  const filteredData = useMemo(() => {
    return data.filter((item) => filterFn(item, searchQuery, filters));
  }, [data, searchQuery, filters, filterFn]);

  // Paginated dataset
  const paginatedData = useMemo(() => {
    const startIndex = (pagination.currentPage - 1) * pagination.pageSize;
    return filteredData.slice(startIndex, startIndex + pagination.pageSize);
  }, [filteredData, pagination]);

  const totalPages = Math.max(1, Math.ceil(filteredData.length / pagination.pageSize));

  // Reset pagination page when filters alter
  const handleSetSearchQuery = useCallback((query: string) => {
    setSearchQuery(query);
    setPagination((prev) => ({ ...prev, currentPage: 1 }));
  }, []);

  const handleSetFilters = useCallback(
    (newFilters: Record<string, unknown> | ((prev: Record<string, unknown>) => Record<string, unknown>)) => {
      setFilters(newFilters);
      setPagination((prev) => ({ ...prev, currentPage: 1 }));
    },
    []
  );

  const changePage = useCallback((page: number) => {
    setPagination((prev) => ({
      ...prev,
      currentPage: Math.max(1, Math.min(page, totalPages)),
    }));
  }, [totalPages]);

  // CRUD actions helper wrappers
  const triggerDelete = useCallback(async (item: T) => {
    const confirmed = await dialog.confirm({
      title: deleteTitle,
      message: deleteMessage,
      confirmLabel: "Delete",
      variant: "destructive",
    });

    if (confirmed) {
      try {
        if (onDeleteItem) {
          await onDeleteItem(item);
        }
        setData((prev) => prev.filter((d) => d.id !== item.id));
        toast.success("Record deleted successfully from operations ledger.");
        // Close details sheet if open
        if (selectedItem?.id === item.id) setSelectedItem(null);
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Failed to remove item.");
      }
    }
  }, [dialog, toast, selectedItem, deleteTitle, deleteMessage, onDeleteItem]);

  const triggerCreate = useCallback((newItem: T) => {
    setData((prev) => [newItem, ...prev]);
    setIsCreateOpen(false);
    toast.success("New operational record created successfully.");
  }, [toast]);

  const triggerUpdate = useCallback((updatedItem: T) => {
    setData((prev) => prev.map((d) => (d.id === updatedItem.id ? updatedItem : d)));
    setIsEditOpen(false);
    if (selectedItem?.id === updatedItem.id) setSelectedItem(updatedItem);
    toast.success("Record details updated successfully.");
  }, [toast, selectedItem]);

  return {
    // States
    data,
    filteredData,
    paginatedData,
    searchQuery,
    filters,
    pagination: {
      ...pagination,
      totalPages,
      totalItems: filteredData.length,
    },
    selectedItem,
    isCreateOpen,
    isEditOpen,
    isFilterDrawerOpen,

    // State setters
    setSelectedItem,
    setIsCreateOpen,
    setIsEditOpen,
    setIsFilterDrawerOpen,
    setSearchQuery: handleSetSearchQuery,
    setFilters: handleSetFilters,
    changePage,

    // Actions
    triggerDelete,
    triggerCreate,
    triggerUpdate,
  };
}
