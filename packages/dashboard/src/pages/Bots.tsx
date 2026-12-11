import React, { useEffect, useState } from 'react';
import {
  Table,
  Alert,
  Pagination,
  Spin,
  Button,
  Space,
  Modal,
  Form,
  Input,
  Select,
  message,
  Popconfirm,
  Typography,
  Card,
  Empty,
  theme,
} from 'antd';
import {
  PlusOutlined,
  ReloadOutlined,
  PlayCircleOutlined,
  PauseCircleOutlined,
  DeleteOutlined,
  RobotOutlined,
} from '@ant-design/icons';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { PageHeader } from '../components/PageHeader';
import { ErrorState } from '../components/ErrorState';
import { StatusBadge, PlatformTag, platformHex, PLATFORMS } from '../components/meta';
import { useApiResource } from '../hooks/useApiResource';

interface Bot {
  id: string;
  name: string;
  platform: string;
  status: string;
  account: { name: string; id: string };
  _count: { logs: number };
  createdAt: string;
  connectedAt?: string | null;
}

interface AccountOption {
  id: string;
  name: string;
  platform: string;
}

const statuses = ['running', 'idle', 'paused', 'error', 'connecting', 'reconnecting'];
const compactView = '(max-width: 1159px)';

function Bots() {
  const { token } = theme.useToken();
  const bots = useApiResource(() => api.get<Bot[]>('/bots'), { refetchLoading: true });
  const accounts = useApiResource(() => api.get<AccountOption[]>('/accounts'), {
    refetchLoading: true,
  });
  const [modalOpen, setModalOpen] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form] = Form.useForm();
  const [params, setParams] = useSearchParams();
  const [compact, setCompact] = useState(() => window.matchMedia?.(compactView).matches ?? false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const search = params.get('q') ?? '';
  const platformFilter = PLATFORMS.find((platform) => platform === params.get('platform'));
  const statusFilter = statuses.find((status) => status === params.get('status'));
  const selectedPlatform = Form.useWatch('platform', form);
  const visibleAccounts = (accounts.data ?? []).filter(
    (account) => account.platform === selectedPlatform,
  );

  useEffect(() => {
    const media = window.matchMedia?.(compactView);
    if (!media) return;
    const change = (event: MediaQueryListEvent) => setCompact(event.matches);
    setCompact(media.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);

  const setFilter = (key: string, value?: string) => {
    setPage(1);
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  };

  const clearFilters = () => {
    setPage(1);
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        for (const key of ['q', 'platform', 'status']) next.delete(key);
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  };

  const handleCreate = async (values: {
    name: string;
    platform: string;
    accountId: string;
    configText?: string;
  }) => {
    if (creating) return;
    setCreating(true);
    try {
      let config: Record<string, unknown> = { pollingInterval: 5000 };
      if (values.configText && values.configText.trim().length > 0) {
        const parsed = JSON.parse(values.configText);
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
          throw new Error('Config must be a JSON object');
        }
        config = parsed;
      }
      await api.post('/bots', {
        name: values.name,
        platform: values.platform,
        accountId: values.accountId,
        config,
      });
      message.success('Bot created');
      setModalOpen(false);
      form.resetFields();
      bots.reload();
    } catch (err) {
      message.error(err instanceof Error ? err.message : String(err));
    } finally {
      setCreating(false);
    }
  };

  const botAction = async (id: string, action: 'start' | 'stop' | 'restart') => {
    if (actionLoading || bots.error) return;
    setActionLoading(id);
    try {
      await api.post(`/bots/${id}/${action}`);
      message.success(`Bot ${action} queued`);
      await bots.reload();
    } catch (err) {
      message.error(String(err));
    } finally {
      setActionLoading(null);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.delete(`/bots/${id}`);
      message.success('Bot deleted');
      bots.reload();
    } catch (err) {
      message.error(String(err));
    }
  };

  const renderName = (name: string, record: Bot) => (
    <Link
      to={`/bots/${encodeURIComponent(record.id)}`}
      state={{ botsSearch: params.toString() }}
      className="bh-bot-link"
    >
      <span
        className="bh-dot"
        aria-hidden="true"
        style={{ background: platformHex(record.platform) }}
      />
      <span>{name}</span>
    </Link>
  );

  const renderActions = (record: Bot) => (
    <Space wrap className="bh-bot-actions">
      {record.status === 'running' ? (
        <Button
          size={compact ? 'middle' : 'small'}
          icon={<PauseCircleOutlined />}
          loading={actionLoading === record.id}
          disabled={actionLoading !== null || Boolean(bots.error)}
          onClick={() => botAction(record.id, 'stop')}
        >
          Stop
        </Button>
      ) : (
        <Button
          size={compact ? 'middle' : 'small'}
          type={compact ? 'default' : 'primary'}
          icon={<PlayCircleOutlined />}
          loading={actionLoading === record.id}
          disabled={
            actionLoading !== null ||
            Boolean(bots.error) ||
            record.status === 'connecting' ||
            record.status === 'reconnecting'
          }
          onClick={() => botAction(record.id, 'start')}
        >
          Start
        </Button>
      )}
      <Button
        size={compact ? 'middle' : 'small'}
        disabled={actionLoading !== null || Boolean(bots.error)}
        onClick={() => botAction(record.id, 'restart')}
      >
        Restart
      </Button>
      <Popconfirm title={`Delete ${record.name}?`} onConfirm={() => handleDelete(record.id)}>
        <Button
          size={compact ? 'middle' : 'small'}
          danger
          type={compact ? 'text' : 'default'}
          disabled={actionLoading !== null || Boolean(bots.error)}
          icon={<DeleteOutlined />}
          aria-label={`Delete ${record.name}`}
        />
      </Popconfirm>
    </Space>
  );

  const columns = [
    { title: 'Name', dataIndex: 'name', key: 'name', render: renderName },
    {
      title: 'Platform',
      dataIndex: 'platform',
      key: 'platform',
      render: (p: string) => <PlatformTag platform={p} />,
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (s: string) => <StatusBadge status={s} />,
    },
    { title: 'Account', dataIndex: ['account', 'name'], key: 'account' },
    {
      title: 'Connected',
      dataIndex: 'connectedAt',
      key: 'connectedAt',
      render: (t?: string | null) =>
        t ? new Date(t).toLocaleString() : <Typography.Text type="secondary">—</Typography.Text>,
    },
    {
      title: 'Logs',
      dataIndex: ['_count', 'logs'],
      key: 'logs',
      render: (v: number) => <Typography.Text type="secondary">{v}</Typography.Text>,
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 205,
      render: (_: unknown, record: Bot) => renderActions(record),
    },
  ];

  const allBots = bots.data ?? [];
  const searchTerm = search.trim().toLowerCase();
  const filtered = Boolean(searchTerm || platformFilter || statusFilter);
  const visibleBots = allBots.filter((bot) => {
    if (platformFilter && bot.platform !== platformFilter) return false;
    if (statusFilter && bot.status !== statusFilter) return false;
    return (
      !searchTerm ||
      [bot.name, bot.account?.name].some((value) => value?.toLowerCase().includes(searchTerm))
    );
  });
  const activePage = Math.max(1, Math.min(page, Math.ceil(visibleBots.length / pageSize)));
  const updatePage = (nextPage: number, nextSize: number) => {
    setPage(nextSize === pageSize ? nextPage : 1);
    setPageSize(nextSize);
  };
  const openCreate = () => setModalOpen(true);
  const empty = (
    <Empty
      image={Empty.PRESENTED_IMAGE_SIMPLE}
      description={filtered ? 'No bots match these filters' : 'No bots yet'}
    >
      {filtered ? (
        <Button onClick={clearFilters}>Clear filters</Button>
      ) : (
        <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
          Create your first bot
        </Button>
      )}
    </Empty>
  );

  return (
    <div>
      <PageHeader
        title="Bots"
        description="Find a bot, check its status, or open its editor."
        extra={
          <>
            <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
              Create Bot
            </Button>
            <Button
              icon={<ReloadOutlined />}
              onClick={bots.reload}
              loading={bots.loading}
              aria-label="Refresh bot list"
            >
              Refresh
            </Button>
          </>
        }
      />
      {bots.error && (
        <div className="bh-bots-warning">
          {bots.data ? (
            <Alert
              type="warning"
              showIcon
              title="Could not refresh the bot list"
              description="Showing the last loaded results. Refresh to re-enable bot actions."
              action={
                <Button size="small" onClick={bots.reload} loading={bots.loading}>
                  Retry
                </Button>
              }
            />
          ) : (
            <ErrorState error={bots.error} onRetry={bots.reload} />
          )}
        </div>
      )}
      {!bots.data && bots.loading ? (
        <div className="bh-bots-loading" role="status">
          <Spin /> Loading bots…
        </div>
      ) : (
        bots.data && (
          <Card className="bh-card bh-bots-panel" variant="borderless">
            <div className="bh-bot-filters" role="group" aria-label="Filter bots">
              <Input.Search
                allowClear
                aria-label="Search by bot or account"
                placeholder="Search by bot or account"
                value={search}
                onChange={(event) => setFilter('q', event.target.value)}
              />
              <Select
                allowClear
                aria-label="Filter by platform"
                placeholder="All platforms"
                value={platformFilter}
                onChange={(value) => setFilter('platform', value)}
                options={PLATFORMS.map((p) => ({ value: p, label: p }))}
              />
              <Select
                allowClear
                aria-label="Filter by status"
                placeholder="All statuses"
                value={statusFilter}
                onChange={(value) => setFilter('status', value)}
                options={statuses.map((value) => ({
                  value,
                  label: value.charAt(0).toUpperCase() + value.slice(1),
                }))}
              />
              {filtered && <Button onClick={clearFilters}>Reset</Button>}
            </div>
            <div className="bh-bot-results" role="status" aria-live="polite">
              <Typography.Text type="secondary">
                {filtered
                  ? `${visibleBots.length} of ${allBots.length} bots`
                  : `${allBots.length} ${allBots.length === 1 ? 'bot' : 'bots'} in your fleet`}
              </Typography.Text>
            </div>
            {visibleBots.length === 0 ? (
              empty
            ) : compact ? (
              <>
                <ul className="bh-bot-list" aria-label="Bots list">
                  {visibleBots
                    .slice((activePage - 1) * pageSize, activePage * pageSize)
                    .map((bot) => (
                      <li
                        className="bh-bot-row"
                        key={bot.id}
                        style={{
                          borderColor: token.colorBorderSecondary,
                          background: token.colorBgContainer,
                        }}
                      >
                        <div className="bh-bot-row-top">
                          {renderName(bot.name, bot)}
                          <StatusBadge status={bot.status} />
                        </div>
                        <div className="bh-bot-row-meta">
                          <PlatformTag platform={bot.platform} />
                          <Typography.Text type="secondary">
                            {bot.account?.name ?? 'No account assigned'}
                          </Typography.Text>
                          <Typography.Text type="secondary">
                            {bot._count?.logs ?? 0} logs
                          </Typography.Text>
                        </div>
                        {renderActions(bot)}
                      </li>
                    ))}
                </ul>
                {visibleBots.length > pageSize && (
                  <Pagination
                    simple
                    current={activePage}
                    pageSize={pageSize}
                    total={visibleBots.length}
                    onChange={updatePage}
                  />
                )}
              </>
            ) : (
              <Table
                dataSource={visibleBots}
                columns={columns}
                rowKey="id"
                loading={bots.loading}
                pagination={{
                  current: activePage,
                  pageSize,
                  onChange: updatePage,
                  showSizeChanger: true,
                }}
                scroll={{ x: 780 }}
              />
            )}
          </Card>
        )
      )}
      <Modal
        title={
          <span>
            <RobotOutlined style={{ color: token.colorPrimary }} /> Create Bot
          </span>
        }
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={() => form.submit()}
        okText="Create Bot"
        confirmLoading={creating}
        okButtonProps={{ disabled: accounts.loading || Boolean(accounts.error) }}
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={handleCreate}
          onValuesChange={(changed) => {
            if ('platform' in changed) form.setFieldValue('accountId', undefined);
          }}
        >
          {accounts.error && (
            <Alert
              type="error"
              title="Could not load platform accounts"
              showIcon
              action={
                <Button size="small" onClick={accounts.reload}>
                  Retry
                </Button>
              }
              style={{ marginBottom: 16 }}
            />
          )}
          <Form.Item name="name" label="Name" rules={[{ required: true }]}>
            <Input placeholder="e.g. Stream Assistant" />
          </Form.Item>
          <Form.Item name="platform" label="Platform" rules={[{ required: true }]}>
            <Select options={PLATFORMS.map((p) => ({ value: p, label: p }))} />
          </Form.Item>
          <Form.Item name="accountId" label="Account" rules={[{ required: true }]}>
            <Select
              showSearch
              placeholder={
                selectedPlatform ? 'Select account for this platform' : 'Select platform first'
              }
              disabled={!selectedPlatform || accounts.loading || Boolean(accounts.error)}
              loading={accounts.loading}
              notFoundContent="No linked accounts for this platform"
              optionFilterProp="label"
              options={visibleAccounts.map((a) => ({ value: a.id, label: a.name }))}
            />
          </Form.Item>
          <Form.Item
            name="configText"
            label="Config (JSON, optional)"
            tooltip="rateLimitPerMinute, rateLimitBudgets, behavior, warming, aiEnabled, channel — fine-tune after creation in the bot editor."
          >
            <Input.TextArea
              rows={5}
              placeholder={'{\n  "rateLimitPerMinute": 30\n}'}
              style={{ fontFamily: 'monospace', fontSize: 12.5 }}
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}

export default Bots;
